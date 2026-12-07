import type { HttpResponse } from "@virtocommerce/test-automation-framework/http";

import { ORGANIZATION_EMPLOYEE, STORE_ADMINISTRATOR } from "@dataset/users.ts";
import { expect, test } from "@fixtures";
import { GetMeDocument } from "@graphql/generated/graphql.ts";
import { MODULES } from "@modules";
import { userNamed } from "@support/users.ts";
import { authHeader, TokenClient } from "@virtocommerce/test-automation-framework/auth";
import { requireFields, Secret } from "@virtocommerce/test-automation-framework/core";
import { GraphqlClient } from "@virtocommerce/test-automation-framework/graphql";
import { HttpClient } from "@virtocommerce/test-automation-framework/http";

const PREVIEW_CODE_PATH = "/api/site-builder/preview-auth/code";
const PREVIEW_GRANT = "site_builder_preview";
/** A customer whom the seeded store lists among its preview users. */
const PREVIEW_CUSTOMER = "user-acme-store-employee-9";

test.describe("preview as a customer (store administrator)", () => {
  test.use({ user: STORE_ADMINISTRATOR, modules: { siteBuilder: MODULES.siteBuilder } });

  test("the frontend answers as the customer once the preview code is exchanged there", async ({
    api,
    apiContext,
    env,
    store,
  }) => {
    const frontend = new HttpClient(apiContext, env.FRONTEND_BASE_URL);
    const code = await test.step("arrange: a preview code for the customer", () =>
      previewCode(api, store.id, PREVIEW_CUSTOMER));

    const token = await test.step("act: exchange the code at the frontend", () =>
      new TokenClient(frontend).exchange(PREVIEW_GRANT, { code }));

    await test.step("assert: the frontend's xAPI answers as the customer, and the token cannot be renewed", async () => {
      const { me } = await new GraphqlClient(frontend.withHeaders(authHeader(token))).execute(GetMeDocument);
      expect(me).toMatchObject({ id: PREVIEW_CUSTOMER });
      expect(token.refreshToken).toBeUndefined();
    });
  });

  test("a preview code works only once", async ({ api, apiContext, env, store }) => {
    const tokens = new TokenClient(new HttpClient(apiContext, env.FRONTEND_BASE_URL));
    const code = await test.step("arrange: a preview code the frontend has exchanged", async () => {
      const created = await previewCode(api, store.id, PREVIEW_CUSTOMER);
      await tokens.exchange(PREVIEW_GRANT, { code: created });
      return created;
    });

    await test.step("act and assert: the second exchange is refused", async () => {
      await expect(tokens.exchange(PREVIEW_GRANT, { code })).rejects.toMatchObject({
        status: 400,
        body: expect.stringContaining("invalid_grant"),
      });
    });
  });

  test("previewing as a customer does not count as the customer signing in", async ({
    api,
    apiContext,
    dataset,
    env,
    store,
  }) => {
    const { userName } = requireFields(dataset.users.get(PREVIEW_CUSTOMER), ["userName"], PREVIEW_CUSTOMER);
    const frontend = new HttpClient(apiContext, env.FRONTEND_BASE_URL);
    const before = await test.step("arrange: the customer's last sign-in", () => lastSignInOf(api, userName));

    await test.step("act: preview the frontend as the customer", async () => {
      const code = await previewCode(api, store.id, PREVIEW_CUSTOMER);
      const token = await new TokenClient(frontend).exchange(PREVIEW_GRANT, { code });
      await new GraphqlClient(frontend.withHeaders(authHeader(token))).execute(GetMeDocument);
    });

    await test.step("assert: the customer's last sign-in is unchanged", async () => {
      expect(await lastSignInOf(api, userName)).toBe(before);
    });
  });

  test("no preview code for anyone but a customer the store lists", async ({ api, store }) => {
    const refused = [
      { who: "a customer the store does not list", userId: "user-acme-store-employee-8" },
      { who: "a store manager the store lists", userId: "user-acme-store-manager-4" },
      { who: "an administrator the store lists", userId: "user-acme-store-administrator" },
    ];

    for (const { who, userId } of refused) {
      await test.step(`act and assert: no code for ${who}`, async () => {
        expect((await requestPreviewCode(api, store.id, userId)).status).toBe(403);
      });
    }
  });
});

test.describe("preview as a customer (signed-in customer)", () => {
  test.use({ user: ORGANIZATION_EMPLOYEE, modules: { siteBuilder: MODULES.siteBuilder } });

  test("a customer cannot get a code to preview as another customer", async ({ api, store }) => {
    const response = await test.step("act: ask for a preview code", () =>
      requestPreviewCode(api, store.id, PREVIEW_CUSTOMER));

    await test.step("assert: the request is forbidden", () => {
      expect(response.status).toBe(403);
    });
  });
});

test.describe("preview as a customer (anonymous)", () => {
  test.use({ modules: { siteBuilder: MODULES.siteBuilder } });

  test("a visitor who is not signed in gets no preview code", async ({ api, store }) => {
    const response = await test.step("act: ask for a preview code", () =>
      requestPreviewCode(api, store.id, PREVIEW_CUSTOMER));

    await test.step("assert: the request needs a sign-in", () => {
      expect(response.status).toBe(401);
    });
  });
});

function requestPreviewCode(api: HttpClient, storeId: string, userId: string): Promise<HttpResponse> {
  return api.post(PREVIEW_CODE_PATH, { json: { storeId, userId } });
}

async function previewCode(api: HttpClient, storeId: string, userId: string): Promise<Secret> {
  return Secret.of((await requestPreviewCode(api, storeId, userId)).expectOk().json<{ code: string }>().code);
}

async function lastSignInOf(api: HttpClient, userName: string): Promise<string | null | undefined> {
  return requireFields(await userNamed(api, userName), ["id"], userName).lastLoginDate;
}
