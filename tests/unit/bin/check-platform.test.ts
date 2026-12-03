import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

const SCRIPT = fileURLToPath(new URL("../../../templates/suite/scripts/check-platform.ts", import.meta.url));
const FIXTURES = join(import.meta.dirname, "fixtures");
const SWAGGER_PATH = "/docs/PlatformUI/swagger.json";

interface Run {
  readonly status: number | null;
  readonly stderr: string;
}

interface Platform {
  readonly server: Server;
  readonly origin: string;
  readonly paths: string[];
}

function listen(statuses: readonly number[]): Promise<Platform> {
  const paths: string[] = [];
  const server = createServer((request, response) => {
    paths.push(request.url ?? "");
    response.writeHead(statuses[Math.min(paths.length - 1, statuses.length - 1)] ?? 503);
    response.end();
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, paths });
    });
  });
}

function close(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

function run(env: Record<string, string>, script = SCRIPT): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, "--attempts", "3", "--delay-ms", "10"], {
      env: { ...process.env, BACKEND_BASE_URL: "", CONFIGURATION: "", ...env },
    });
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("close", (status) => resolve({ status, stderr }));
  });
}

test.describe("check-platform", () => {
  test("exits 0 when a later attempt answers 2xx", async () => {
    const { server, origin, paths } = await listen([503, 503, 200]);
    try {
      const result = await run({ BACKEND_BASE_URL: origin });
      expect(result.status).toBe(0);
      expect(paths).toEqual([SWAGGER_PATH, SWAGGER_PATH, SWAGGER_PATH]);
    } finally {
      await close(server);
    }
  });

  test("names the origin, the path, the status and the wait when the platform keeps answering 503", async () => {
    const { server, origin } = await listen([503]);
    try {
      const result = await run({ BACKEND_BASE_URL: origin });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(origin);
      expect(result.stderr).toContain(SWAGGER_PATH);
      expect(result.stderr).toContain("503");
      expect(result.stderr).toContain("3 attempts");
      expect(result.stderr).toContain("still starting");
    } finally {
      await close(server);
    }
  });

  test("names the settings that switch the schemas on, at once, when the platform serves no OpenAPI document", async () => {
    const { server, origin, paths } = await listen([404]);
    try {
      const result = await run({ BACKEND_BASE_URL: origin });
      expect(result.status).toBe(1);
      expect(paths).toEqual([SWAGGER_PATH]);
      expect(result.stderr).toContain(origin);
      expect(result.stderr).toContain("VirtoCommerce:Swagger:Enable=true");
      expect(result.stderr).toContain("VirtoCommerce:GraphQLPlayground:Enable=true");
      expect(result.stderr).not.toContain("still starting");
    } finally {
      await close(server);
    }
  });

  test("names the connection error when nothing listens", async () => {
    const { server, origin } = await listen([200]);
    await close(server);
    const result = await run({ BACKEND_BASE_URL: origin });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("ECONNREFUSED");
    expect(result.stderr).toContain(origin);
  });

  test("accepts a self-signed certificate only with VERIFY_SSL=false", async () => {
    const server = createHttpsServer(
      {
        key: readFileSync(join(FIXTURES, "test-only-localhost.key.pem")),
        cert: readFileSync(join(FIXTURES, "test-only-localhost.cert.pem")),
      },
      (_request, response) => {
        response.writeHead(200);
        response.end();
      },
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    try {
      const origin = `https://localhost:${(server.address() as AddressInfo).port}`;

      const strict = await run({ BACKEND_BASE_URL: origin, VERIFY_SSL: "true", NODE_TLS_REJECT_UNAUTHORIZED: "" });
      const relaxed = await run({ BACKEND_BASE_URL: origin, VERIFY_SSL: "false", NODE_TLS_REJECT_UNAUTHORIZED: "" });

      expect(strict.status).toBe(1);
      expect(strict.stderr).toContain("DEPTH_ZERO_SELF_SIGNED_CERT");
      expect(relaxed.status, relaxed.stderr).toBe(0);
    } finally {
      await close(server);
    }
  });

  test("names the variable when BACKEND_BASE_URL is unset", async () => {
    const result = await run({});
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("BACKEND_BASE_URL");
  });
  test("names the variable and the value when BACKEND_BASE_URL is not an http or https URL", async () => {
    for (const value of ["not a url", "ftp://example.com"]) {
      const result = await run({ BACKEND_BASE_URL: value });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("BACKEND_BASE_URL");
      expect(result.stderr).toContain(value);
      expect(result.stderr).toContain("http or https");
      expect(result.stderr).not.toContain("TypeError");
    }
  });
});

test.describe("check-platform in a suite with configurations", () => {
  let suite = "";
  let script = "";

  test.beforeEach(() => {
    suite = mkdtempSync(join(tmpdir(), "check-platform-"));
    mkdirSync(join(suite, "scripts"));
    mkdirSync(join(suite, "configurations"));
    script = join(suite, "scripts", "check-platform.ts");
    copyFileSync(SCRIPT, script);
  });

  test.afterEach(() => {
    rmSync(suite, { recursive: true, force: true });
  });

  test("keeps the configuration file's value under a blank line of the secrets file", async () => {
    const { server, origin } = await listen([200]);
    try {
      writeFileSync(join(suite, "configurations", "acme.json"), JSON.stringify({ BACKEND_BASE_URL: origin }));
      writeFileSync(join(suite, ".env.acme"), "BACKEND_BASE_URL=\nADMIN_PASSWORD=secret\n");

      const result = await run({ CONFIGURATION: "acme" }, script);

      expect(result.status, result.stderr).toBe(0);
    } finally {
      await close(server);
    }
  });

  test("asks for a configuration when the suite has configurations and names none", async () => {
    writeFileSync(join(suite, "configurations", "acme.json"), "{}");

    const result = await run({}, script);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Name the configuration to run with CONFIGURATION; the configurations are: acme");
  });

  test("names the file of a configuration that is not valid JSON, without a stack trace", async () => {
    writeFileSync(join(suite, "configurations", "acme.json"), "{");

    const result = await run({ CONFIGURATION: "acme" }, script);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("configurations/acme.json is not valid JSON");
    expect(result.stderr).not.toContain("SyntaxError");
  });

  test("refuses a configuration name that would leave the suite", async () => {
    const result = await run({ CONFIGURATION: "../acme" }, script);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("must be lower-case letters, digits and _");
  });
});
