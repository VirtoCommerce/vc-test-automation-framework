import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { APIRequestContext } from "@playwright/test";

import { createServer } from "node:http";

import { expect, request, test } from "@playwright/test";

import { HttpClient, HttpError } from "@/http";
import { readFrontendVersion, unmetFrontendReason, unmetVersionReason } from "@/modules";

const SWITCHER = { feature: "organization switcher", minVersion: "2.63.0" };

test.describe("unmetFrontendReason", () => {
  test("meets a requirement with the same or a newer release", () => {
    expect(unmetFrontendReason("2.63.0", SWITCHER)).toBeUndefined();
    expect(unmetFrontendReason("2.64.1", SWITCHER)).toBeUndefined();
  });

  test("counts an edge build as the release it leads to", () => {
    expect(unmetFrontendReason("2.63.0-alpha.12", SWITCHER)).toBeUndefined();
    expect(unmetFrontendReason("2.63.0+sha.5114f85", SWITCHER)).toBeUndefined();
  });

  test("names the feature when the frontend is older", () => {
    expect(unmetFrontendReason("2.62.0", SWITCHER)).toBe(
      "frontend 2.62.0 is older than 2.63.0 (organization switcher)",
    );
  });

  test("takes a frontend that serves no version as too old", () => {
    expect(unmetFrontendReason(undefined, SWITCHER)).toBe(
      "frontend serves no version, so it is older than 2.63.0 (organization switcher)",
    );
  });

  test("names the feature when the frontend has passed the range", () => {
    const requirement = { feature: "old menu", beforeVersion: "3.0.0" };

    expect(unmetFrontendReason("3.0.0", requirement)).toBe("frontend 3.0.0 is not older than 3.0.0 (old menu)");
    expect(unmetFrontendReason(undefined, requirement)).toBeUndefined();
  });

  test("throws for a version in another form", () => {
    expect(() => unmetFrontendReason("%APP_VERSION%", SWITCHER)).toThrow("is not a module version");
  });
});

test.describe("unmetVersionReason", () => {
  test("names the subject and the range it misses", () => {
    expect(unmetVersionReason("VirtoCommerce.Quote", "3.1010.0", { minVersion: "3.1020.0" })).toBe(
      "VirtoCommerce.Quote 3.1010.0 is older than 3.1020.0",
    );
    expect(unmetVersionReason("frontend", "2.63.0", { minVersion: "2.63.0", beforeVersion: "3.0.0" })).toBeUndefined();
  });
});

test.describe("readFrontendVersion", () => {
  let server: Server;
  let context: APIRequestContext;
  let client: HttpClient;
  let planned: { readonly status: number; readonly page: string } = { status: 200, page: "" };

  test.beforeAll(async () => {
    server = createServer((_incoming, outgoing) => {
      outgoing.writeHead(planned.status, { "content-type": "text/html" }).end(planned.page);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    context = await request.newContext();
    client = new HttpClient(context, `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  });

  test.afterAll(async () => {
    await context.dispose();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  test("reads the version of the page's version tag", async () => {
    planned = {
      status: 200,
      page: '<html><head><meta charset="UTF-8" />\n    <meta name="version" content="2.64.0-alpha.3" /></head></html>',
    };

    expect(await readFrontendVersion(client)).toBe("2.64.0-alpha.3");
  });

  test("reads the version tag whatever the order and quotes of its attributes", async () => {
    planned = {
      status: 200,
      page: '<head><meta data-name="version" content="1.0.0"><meta content=\'2.63.0\' name=version /></head>',
    };

    expect(await readFrontendVersion(client)).toBe("2.63.0");
  });

  test("returns nothing for a page without a version tag", async () => {
    planned = { status: 200, page: '<html><head><meta name="robots" content="noindex" /></head></html>' };

    expect(await readFrontendVersion(client)).toBeUndefined();
  });

  test("fails when the frontend does not answer with a success status", async () => {
    planned = { status: 502, page: "Bad gateway" };

    await expect(readFrontendVersion(client)).rejects.toThrow(HttpError);
  });
});
