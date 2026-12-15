import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { maskSecrets, maskTraceArchive, Secret, uniqueId } from "@/core";

import { damagedZipOf, textsOf, zipOf } from "./zip-file.ts";

const MASKED = "[SECRET]";

function traceOf(values: { password: string; token: string; body: string }): Record<string, string> {
  const fill = { method: "fill", params: { selector: "#p", strict: true, value: values.password } };
  const input = ["INPUT", { __playwright_value_: values.password, type: "password", id: "p" }];
  const evaluate = `() => fetch("/token", { headers: { Authorization: "Bearer ${values.token}" }, body: JSON.stringify({ password: "${values.body}" }) })`;
  const request = {
    request: {
      method: "POST",
      headers: [
        { name: "Accept", value: "*/*" },
        { name: "Authorization", value: `Bearer ${values.token}` },
      ],
      postData: { mimeType: "application/json", _sha1: "body.json" },
    },
  };
  return {
    "trace.trace": [
      JSON.stringify({ type: "before", callId: "call@1", class: "Frame", ...fill }),
      JSON.stringify({ type: "log", callId: "call@1", message: `  fill(${JSON.stringify(values.password)})` }),
      JSON.stringify({ type: "frame-snapshot", snapshot: { html: ["HTML", {}, ["BODY", {}, input]] } }),
      JSON.stringify({
        type: "before",
        callId: "call@2",
        method: "evaluateExpression",
        params: { expression: evaluate },
      }),
    ].join("\n"),
    "trace.network": JSON.stringify({ type: "resource-snapshot", snapshot: request }),
    "trace.stacks": "{}",
    "resources/body.json": JSON.stringify({ password: values.body }),
  };
}

test.describe("maskTraceArchive", () => {
  let dir: string;

  test.beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "trace-masking-"));
  });

  test.afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("masks a typed password, a bearer token and a password sent in a body, which no test registered", () => {
    const values = { password: uniqueId("typed"), token: uniqueId("token"), body: uniqueId("body") };
    const path = join(dir, "trace.zip");
    writeFileSync(path, zipOf(traceOf(values)));

    expect(maskTraceArchive(path)).toBe(true);

    const texts = textsOf(readFileSync(path));
    expect(Object.keys(texts)).toEqual(["trace.trace", "trace.network", "trace.stacks", "resources/body.json"]);
    for (const text of Object.values(texts)) {
      for (const value of Object.values(values)) {
        expect(text).not.toContain(value);
      }
    }
    expect(JSON.parse(texts["resources/body.json"] ?? "")).toEqual({ password: MASKED });
    expect(texts["trace.network"]).toContain(`{"name":"Authorization","value":"${MASKED}"}`);
  });

  test("registers what it finds, so the other files of the run are masked too", () => {
    const values = { password: uniqueId("typed"), token: uniqueId("token"), body: uniqueId("body") };
    const path = join(dir, "trace.zip");
    writeFileSync(path, zipOf(traceOf(values)));

    maskTraceArchive(path);

    expect(maskSecrets(`Fill "${values.password}" getByTestId('password')`)).toBe(
      `Fill "${MASKED}" getByTestId('password')`,
    );
  });

  test("masks the tokens and the sign-in cookie of the storage state a context starts with", () => {
    const access = uniqueId("access");
    const refresh = uniqueId("refresh");
    const cookie = uniqueId("cookie-value-of-the-session");
    const entry = JSON.stringify({ token_type: "Bearer", access_token: access, refresh_token: refresh });
    const state = {
      cookies: [{ name: ".AspNetCore.Identity.Application", value: cookie, domain: "localhost", path: "/" }],
      origins: [{ origin: "https://localhost:3000", localStorage: [{ name: "auth", value: entry }] }],
    };
    const path = join(dir, "trace.zip");
    writeFileSync(
      path,
      zipOf({ "trace.trace": JSON.stringify({ method: "setStorageState", params: { storageState: state } }) }),
    );

    maskTraceArchive(path);

    const text = textsOf(readFileSync(path))["trace.trace"] ?? "";
    for (const value of [access, refresh, cookie]) {
      expect(text).not.toContain(value);
    }
    expect(text).toContain('"name":"auth"');
  });

  test("masks a registered secret typed into a field that is not a password field", () => {
    const value = Secret.of(uniqueId("registered")).reveal();
    const path = join(dir, "trace.zip");
    writeFileSync(path, zipOf({ "trace.trace": JSON.stringify({ method: "fill", params: { value } }) }));

    maskTraceArchive(path);

    expect(textsOf(readFileSync(path))["trace.trace"]).toBe(
      JSON.stringify({ method: "fill", params: { value: MASKED } }),
    );
  });

  test("leaves an archive without secrets as it is", () => {
    const path = join(dir, "trace.zip");
    const archive = zipOf({ "trace.trace": JSON.stringify({ method: "click", params: { selector: "#go" } }) });
    writeFileSync(path, archive);

    expect(maskTraceArchive(path)).toBe(false);
    expect(readFileSync(path).equals(archive)).toBe(true);
  });

  test("leaves a zip that is not a trace, a file that is not a zip and a missing file as they are", () => {
    const report = join(dir, "report.zip");
    const archive = zipOf({ "result.json": JSON.stringify({ password: uniqueId("report") }) });
    writeFileSync(report, archive);
    const text = join(dir, "notes.zip");
    writeFileSync(text, "not an archive");

    expect(maskTraceArchive(report)).toBe(false);
    expect(readFileSync(report).equals(archive)).toBe(true);
    expect(maskTraceArchive(text)).toBe(false);
    expect(maskTraceArchive(join(dir, "missing.zip"))).toBe(false);
  });

  test("registers no label text that a frontend's translations hold under a credential's name", () => {
    const label = `Password ${uniqueId("label").slice(-4)}`;
    const locale = { password: label, confirmPassword: "Confirm password", newPassword: "New password" };
    const path = join(dir, "trace.zip");
    writeFileSync(path, zipOf({ "trace.trace": "{}", "resources/en.json": JSON.stringify(locale) }));

    maskTraceArchive(path);

    for (const text of Object.values(locale)) {
      expect(maskSecrets(`getByLabel("${text}")`)).toBe(`getByLabel("${text}")`);
    }
  });

  test("leaves a trace whose compressed data is damaged as it is, without throwing", () => {
    const path = join(dir, "trace.zip");
    const archive = damagedZipOf("trace.trace");
    writeFileSync(path, archive);

    expect(maskTraceArchive(path)).toBe(false);
    expect(readFileSync(path).equals(archive)).toBe(true);
  });
});
