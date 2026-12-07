import type { StoreUnderTest } from "@support/store-under-test.ts";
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
const PREVIEW_AS = "builder:preview-as";
const PREVIEW_USERS_SETTING = "SiteBuilder.Store.PreviewUserIds";
/**
 * A customer the seeded store lists among its preview users. No test signs them in, so only the seed sets their last
 * sign-in.
 */
const PREVIEW_CUSTOMER = "user-acme-store-employee-9";

const REFUSED_PREVIEW_USERS = [
  {
    who: "a customer the store does not list",
    userId: "user-acme-store-employee-2",
    listed: false,
    account: { userType: "Customer", isAdministrator: false },
  },
  {
    who: "a store manager the store lists",
    userId: "user-acme-store-manager-4",
    listed: true,
    account: { userType: "Manager", isAdministrator: false },
  },
  {
    who: "an administrator the store lists",
    userId: "user-acme-store-administrator",
    listed: true,
    account: { isAdministrator: true },
  },
] as const;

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

    await test.step("assert: the frontend's xAPI answers as the customer", async () => {
      const { me } = await new GraphqlClient(frontend.withHeaders(authHeader(token))).execute(GetMeDocument);
      expect(me).toMatchObject({ id: PREVIEW_CUSTOMER });
    });
  });

  test("a preview cannot be renewed", async ({ api, apiContext, env, store }) => {
    const frontend = new HttpClient(apiContext, env.FRONTEND_BASE_URL);
    const code = await test.step("arrange: a preview code for the customer", () =>
      previewCode(api, store.id, PREVIEW_CUSTOMER));

    const token = await test.step("act: exchange the code at the frontend, asking for a refresh token", () =>
      new TokenClient(frontend).exchange(PREVIEW_GRANT, { code, scope: "offline_access" }));

    await test.step("assert: the token comes without a refresh token", () => {
      expect(token.refreshToken).toBeUndefined();
    });
  });

  test("a preview code works only once", async ({ api, apiContext, env, store }) => {
    const frontend = new HttpClient(apiContext, env.FRONTEND_BASE_URL);
    const tokens = new TokenClient(frontend);
    const code = await test.step("arrange: a preview code the frontend has exchanged", async () => {
      const created = await previewCode(api, store.id, PREVIEW_CUSTOMER);
      await tokens.exchange(PREVIEW_GRANT, { code: created });
      return created;
    });

    await test.step("act and assert: the second exchange is refused", async () => {
      await expect(tokens.exchange(PREVIEW_GRANT, { code })).rejects.toMatchObject({
        status: 400,
        body: expect.stringContaining("token_invalid"),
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

  for (const { who, userId, listed, account } of REFUSED_PREVIEW_USERS) {
    test(`no preview code for ${who}`, async ({ api, store }) => {
      await test.step("arrange: the user and the store's preview users are as seeded", async () => {
        expect((await api.get(`/api/platform/security/users/id/${userId}`)).expectOk().json()).toMatchObject(account);
        expect(previewUserIdsOf(store).includes(userId)).toBe(listed);
      });

      await test.step("act and assert: the request is forbidden", async () => {
        expect((await requestPreviewCode(api, store.id, userId)).status).toBe(403);
      });
    });
  }
});

test.describe("preview as a customer (new back-office user)", () => {
  test.use({ modules: { siteBuilder: MODULES.siteBuilder } });

  test("a back-office user without the preview permission gets no preview code", async ({ arrange, store }) => {
    const { credentials } = await test.step("arrange: a back-office user of the store without roles", () =>
      arrange.security.platformUser());
    const editor = await test.step("arrange: the user signs in", () => arrange.security.signIn(credentials));

    await test.step("act and assert: the request is forbidden", async () => {
      expect((await requestPreviewCode(editor, store.id, PREVIEW_CUSTOMER)).status).toBe(403);
    });
  });

  test("a back-office user with the preview permission gets a preview code", async ({ arrange, store }) => {
    const role = await test.step("arrange: a role that may preview as a customer", () =>
      arrange.security.role([PREVIEW_AS]));
    const { credentials } = await test.step("arrange: a back-office user of the store with the role", () =>
      arrange.security.platformUser({ roles: [{ id: role.id, name: role.name }] }));
    const editor = await test.step("arrange: the user signs in", () => arrange.security.signIn(credentials));

    await test.step("act and assert: the user gets a preview code", async () => {
      expect((await requestPreviewCode(editor, store.id, PREVIEW_CUSTOMER)).status).toBe(200);
    });
  });
});

test.describe("preview as a customer (signed-in customer)", () => {
  test.use({ user: ORGANIZATION_EMPLOYEE, modules: { siteBuilder: MODULES.siteBuilder } });

  test("a signed-in customer gets no preview code", async ({ api, store }) => {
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
  const { code } = requireFields(
    (await requestPreviewCode(api, storeId, userId)).expectOk().json<{ code?: string }>(),
    ["code"],
    `The preview code for ${userId}`,
  );
  return Secret.of(code);
}

function previewUserIdsOf(store: StoreUnderTest): string[] {
  const { value } = requireFields(
    store.settings?.find(({ name }) => name === PREVIEW_USERS_SETTING),
    ["value"],
    PREVIEW_USERS_SETTING,
  );
  return String(value).split("\n");
}

async function lastSignInOf(api: HttpClient, userName: string): Promise<string> {
  return requireFields(await userNamed(api, userName), ["lastLoginDate"], userName).lastLoginDate;
}
