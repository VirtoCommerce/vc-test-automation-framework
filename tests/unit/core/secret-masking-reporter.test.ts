import type { TestCase, TestResult } from "@playwright/test/reporter";

import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { Secret, SecretMaskingReporter } from "@/core";

import { damagedZipOf, textsOf, zipOf } from "./zip-file.ts";

const MASKED = "[SECRET]";

const VALUE = 'masking-Pa"ssword-42';

const testCase = {} as TestCase;

function resultWith(attachments: TestResult["attachments"]): TestResult {
  return { attachments } as TestResult;
}

test.describe("SecretMaskingReporter", () => {
  let dir: string;

  test.beforeAll(() => {
    Secret.of(VALUE);
  });

  test.beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "secret-masking-"));
  });

  test.afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test("masks a secret in a step title of an Allure result, where it is JSON-escaped", () => {
    const result = join(dir, "a-result.json");
    writeFileSync(result, JSON.stringify({ steps: [{ name: `Fill "${VALUE}" getByTestId('login-password')` }] }));

    new SecretMaskingReporter({ dirs: [dir] }).onEnd();

    const text = readFileSync(result, "utf8");
    expect(text).not.toContain(JSON.stringify(VALUE).slice(1, -1));
    expect(JSON.parse(text)).toEqual({ steps: [{ name: `Fill "${MASKED}" getByTestId('login-password')` }] });
  });

  test("masks text files in nested directories and leaves binary files as they are", () => {
    mkdirSync(join(dir, "nested"));
    const context = join(dir, "nested", "error-context.md");
    const screenshot = join(dir, "nested", "test-failed-1.png");
    writeFileSync(context, `typed ${VALUE}`);
    writeFileSync(screenshot, `png ${VALUE}`);

    new SecretMaskingReporter({ dirs: [dir] }).onEnd();

    expect(readFileSync(context, "utf8")).toBe(`typed ${MASKED}`);
    expect(readFileSync(screenshot, "utf8")).toBe(`png ${VALUE}`);
  });

  test("masks the other files past a link that points nowhere, and does not follow links", () => {
    mkdirSync(join(dir, "gone"));
    symlinkSync(join(dir, "gone"), join(dir, "a-dangling-link"), "junction");
    rmSync(join(dir, "gone"), { recursive: true });
    symlinkSync(dir, join(dir, "b-loop"), "junction");
    const result = join(dir, "c-result.json");
    writeFileSync(result, `"${VALUE}"`);

    new SecretMaskingReporter({ dirs: [dir] }).onEnd();

    expect(readFileSync(result, "utf8")).toBe(`"${MASKED}"`);
  });

  test("masks the output directories of the projects", () => {
    const outputDir = join(dir, "test-results");
    mkdirSync(outputDir);
    const context = join(outputDir, "error-context.md");
    writeFileSync(context, `typed ${VALUE}`);
    const reporter = new SecretMaskingReporter({ dirs: [] });

    reporter.onBegin({ projects: [{ outputDir }] });
    reporter.onEnd();

    expect(readFileSync(context, "utf8")).toBe(`typed ${MASKED}`);
  });

  test("masks the trace a test attached as the test ends, with the option for traces", () => {
    const trace = join(dir, "trace.zip");
    writeFileSync(trace, zipOf({ "trace.trace": JSON.stringify({ params: { value: VALUE } }) }));
    const reporter = new SecretMaskingReporter({ dirs: [dir], traces: true });

    reporter.onTestEnd(testCase, resultWith([{ name: "trace", contentType: "application/zip", path: trace }]));

    expect(textsOf(readFileSync(trace))["trace.trace"]).toBe(JSON.stringify({ params: { value: MASKED } }));
  });

  test("masks nothing when the run ends, with the option for traces", () => {
    const result = join(dir, "a-result.json");
    writeFileSync(result, `"${VALUE}"`);

    new SecretMaskingReporter({ dirs: [dir], traces: true }).onEnd();

    expect(readFileSync(result, "utf8")).toBe(`"${VALUE}"`);
  });

  test("masks no trace as a test ends, without the option for traces", () => {
    const trace = join(dir, "trace.zip");
    const archive = zipOf({ "trace.trace": JSON.stringify({ params: { value: VALUE } }) });
    writeFileSync(trace, archive);

    new SecretMaskingReporter({ dirs: [] }).onTestEnd(
      testCase,
      resultWith([{ name: "trace", contentType: "application/zip", path: trace }]),
    );

    expect(readFileSync(trace).equals(archive)).toBe(true);
  });

  test("masks the trace archives in the directories when the run ends", () => {
    mkdirSync(join(dir, "nested"));
    const trace = join(dir, "nested", "trace.zip");
    writeFileSync(trace, zipOf({ "trace.trace": JSON.stringify({ params: { value: VALUE } }) }));

    new SecretMaskingReporter({ dirs: [dir] }).onEnd();

    expect(textsOf(readFileSync(trace))["trace.trace"]).toBe(JSON.stringify({ params: { value: MASKED } }));
  });

  test("masks the files past a trace archive whose data is damaged", () => {
    writeFileSync(join(dir, "a-trace.zip"), damagedZipOf("trace.trace"));
    const result = join(dir, "z-result.json");
    writeFileSync(result, JSON.stringify({ name: VALUE }));

    new SecretMaskingReporter({ dirs: [dir] }).onEnd();

    expect(JSON.parse(readFileSync(result, "utf8"))).toEqual({ name: MASKED });
  });

  test("leaves a file without secrets untouched", () => {
    const result = join(dir, "b-result.json");
    writeFileSync(result, '{"name":"plain"}');

    new SecretMaskingReporter({ dirs: [dir] }).onEnd();

    expect(readFileSync(result, "utf8")).toBe('{"name":"plain"}');
  });

  test("ignores a directory that does not exist", () => {
    expect(() => new SecretMaskingReporter({ dirs: [join(dir, "missing")] }).onEnd()).not.toThrow();
  });

  test("writes nothing to the console", () => {
    expect(new SecretMaskingReporter({ dirs: [] }).printsToStdio()).toBe(false);
  });
});
