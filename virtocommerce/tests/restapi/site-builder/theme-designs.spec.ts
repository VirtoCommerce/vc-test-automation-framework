import type { DesignStore } from "@arrange";
import type { DesignBuild, ThemeDesign, ThemeDesignList, ThemeDesignRefusal } from "@builders/theme-design.ts";
import type { Arrange } from "@fixtures";
import type { HttpClient } from "@virtocommerce/test-automation-framework/http";

import {
  BASE_DESIGN,
  designCss,
  designFiles,
  EXAMPLE_COLOR,
  newDesignCss,
  OTHER_BUILT_IN_DESIGN,
  THEME_PATHS,
} from "@builders/theme-design.ts";
import { STORE_ADMINISTRATOR } from "@dataset/users.ts";
import { expect, test } from "@fixtures";
import { PLATFORM_FEATURES } from "@modules";
import { requireFields } from "@virtocommerce/test-automation-framework/core";

const NEW_COLOR = "#aa3300";
const NEW_TITLE = "Acme autumn";
const OUTDATED_VERSION = "0".repeat(64);
const READ_CONTENT = "builder:read";
const READ_DESIGNS = "builder:theme";
const EDIT_CONTENT = "builder:update";
const PUBLISH = "builder:publish";

test.use({ platformFeatures: { themeDesigns: PLATFORM_FEATURES.themeDesigns } });

test.describe("store designs (store administrator)", () => {
  test.use({ user: STORE_ADMINISTRATOR });

  test("a design created from an example is what the store shows after the next publication", async ({
    api,
    arrange,
  }) => {
    const { id: storeId } = await test.step("arrange: a store without designs", () => arrange.themeDesigns.store());

    const created = await test.step(`act: create the design "${NEW_TITLE}" from ${BASE_DESIGN}`, async () =>
      (await api.post(THEME_PATHS.design, { query: { storeId }, json: { base: BASE_DESIGN, title: NEW_TITLE } }))
        .expectOk()
        .json<ThemeDesign>());

    await test.step("assert: the design has the files of the example under its own name", () => {
      expect(created).toMatchObject({ name: "sb-acme-autumn", title: NEW_TITLE, base: BASE_DESIGN });
      expect(created.files).toEqual(designFiles("sb-acme-autumn", EXAMPLE_COLOR));
    });
    await test.step("assert: the store lists it as new and chooses it only as a draft", async () => {
      const { choice, designs } = await designsOf(api, storeId);
      expect(designs).toMatchObject([{ name: "sb-acme-autumn", title: NEW_TITLE, status: "new" }]);
      expect(choice.draft).toBe("sb-acme-autumn");
      expect(choice.live).not.toBe("sb-acme-autumn");
    });
  });

  test("a store that has chosen no design shows the default one, even with a single design of its own", async ({
    api,
    arrange,
  }) => {
    const store = await test.step("arrange: a store without designs", () => arrange.themeDesigns.store());
    const query = { storeId: store.id };

    const design = await test.step("act: create a design and keep the choice", async () => {
      const json = { base: BASE_DESIGN, title: NEW_TITLE, keepChoice: true };
      const created = (await api.post(THEME_PATHS.design, { query, json })).expectOk().json<ThemeDesign>();
      return requireFields(created, ["name", "sourcesHash"], `The design ${NEW_TITLE}`);
    });
    await test.step("act: save its CSS and publish", async () => {
      const json = newDesignCss(design.name, design.sourcesHash, designCss(design.name, EXAMPLE_COLOR));
      (await api.put(THEME_PATHS.builtCss, { query, json })).expectOk();
      (await publish(api, store)).expectOk();
    });

    await test.step("assert: the design is published and the store has chosen none", async () => {
      const { choice, designs } = await designsOf(api, store.id);
      expect(designs).toMatchObject([{ name: design.name, status: "published" }]);
      expect(choice).toMatchObject({ draft: null, live: null });
    });
  });

  test("changed sources are saved and need new CSS", async ({ api, arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design with CSS", () => arrange.themeDesigns.builtDesign(storeId));
    const files = designFiles(design.name, NEW_COLOR);

    await test.step("act: save the design with another colour", async () => {
      const json = { name: design.name, files, baseHash: design.sourcesHash };
      (await api.put(THEME_PATHS.sources, { query: { storeId }, json })).expectOk();
    });

    await test.step("assert: the design has the new files and its CSS is out of date", async () => {
      const saved = await designOf(api, storeId, design.name);
      expect(saved.files).toEqual(files);
      expect(saved.sourcesHash).not.toBe(design.sourcesHash);
      expect(saved.stale).toBe(true);
    });
  });

  test("saved CSS is the CSS of the design", async ({ api, arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design without CSS", () => arrange.themeDesigns.design(storeId));
    const css = designCss(design.name, NEW_COLOR);
    await test.step("arrange: the design has no CSS to show", async () => {
      expect((await builtCssOf(api, storeId, design.name)).status).toBe(404);
    });

    await test.step("act: save the CSS", async () => {
      const json = newDesignCss(design.name, design.sourcesHash, css);
      (await api.put(THEME_PATHS.builtCss, { query: { storeId }, json })).expectOk();
    });

    await test.step("assert: the design shows the CSS and is up to date", async () => {
      expect((await builtCssOf(api, storeId, design.name)).expectOk().text).toBe(css);
      expect((await designOf(api, storeId, design.name)).stale).toBe(false);
    });
  });

  test("a renamed design keeps its technical name and its look", async ({ api, arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design with CSS", () => arrange.themeDesigns.builtDesign(storeId));

    await test.step(`act: rename the design to "${NEW_TITLE}"`, async () => {
      const json = { name: design.name, title: NEW_TITLE, baseHash: design.sourcesHash };
      (await api.patch(THEME_PATHS.design, { query: { storeId }, json })).expectOk();
    });

    await test.step("assert: only the title changed", async () => {
      const { designs } = await designsOf(api, storeId);
      expect(designs).toMatchObject([{ name: design.name, title: NEW_TITLE }]);
      expect(await designOf(api, storeId, design.name)).toMatchObject({ files: design.files, stale: false });
    });
  });

  test("a copy of a design is a separate design that the store does not show", async ({ api, arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design", () => arrange.themeDesigns.design(storeId));

    const copy = await test.step("act: copy the design", async () =>
      (await api.post(THEME_PATHS.design, { query: { storeId }, json: { copyOf: design.name } }))
        .expectOk()
        .json<ThemeDesign>());

    await test.step("assert: the copy has the same files under its own name", () => {
      const name = `${design.name}-copy`;
      expect(copy).toMatchObject({ name, title: `${design.title} (copy)` });
      expect(copy.files).toEqual(designFiles(name, EXAMPLE_COLOR));
    });
    await test.step("assert: the store has both designs and still chooses the first", async () => {
      const { choice, designs } = await designsOf(api, storeId);
      expect(designs.map(({ name }) => name).toSorted()).toEqual([design.name, `${design.name}-copy`].toSorted());
      expect(choice.draft).toBe(design.name);
    });
  });

  test("a deleted design comes back with its look", async ({ api, arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design with CSS", () => arrange.themeDesigns.builtDesign(storeId));

    await test.step("act: delete the design", async () => {
      const query = { storeId, name: design.name, baseHash: design.sourcesHash };
      (await api.delete(THEME_PATHS.design, { query })).expectOk();
    });
    await test.step(`assert: the design is deleted and the store falls back to ${BASE_DESIGN}`, async () => {
      const { choice, designs } = await designsOf(api, storeId);
      expect(designs).toMatchObject([{ name: design.name, status: "deleted" }]);
      expect(choice.draft).toBe(BASE_DESIGN);
    });

    await test.step("act: restore the design", async () => {
      (await api.post(THEME_PATHS.restore, { query: { storeId, name: design.name } })).expectOk();
    });
    await test.step("assert: the store shows the design again, with its files and CSS", async () => {
      expect((await designsOf(api, storeId)).choice.draft).toBe(design.name);
      expect(await designOf(api, storeId, design.name)).toMatchObject({ files: design.files, stale: false });
      expect((await builtCssOf(api, storeId, design.name)).expectOk().text).toBe(design.css);
    });
  });

  test("a publication removes a deleted design for good", async ({ api, arrange }) => {
    const store = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a published design", () => arrange.themeDesigns.publishedDesign(store));

    await test.step("act: delete the design and publish", async () => {
      const query = { storeId: store.id, name: design.name, baseHash: design.sourcesHash };
      (await api.delete(THEME_PATHS.design, { query })).expectOk();
      (await publish(api, store)).expectOk();
    });

    await test.step(`assert: the store shows ${BASE_DESIGN} and has no designs of its own`, async () => {
      const { choice, designs } = await designsOf(api, store.id);
      expect(designs).toEqual([]);
      expect(choice.live).toBe(BASE_DESIGN);
    });
    await test.step("assert: the design cannot be restored", async () => {
      const restored = await api.post(THEME_PATHS.restore, { query: { storeId: store.id, name: design.name } });
      expect(restored.status).toBe(400);
    });
  });

  test("a design deleted before its first publication does not stop the theme from being published", async ({
    api,
    arrange,
  }) => {
    const store = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design that was never published", () =>
      arrange.themeDesigns.builtDesign(store.id));
    await test.step("arrange: the design is deleted", async () => {
      const query = { storeId: store.id, name: design.name, baseHash: design.sourcesHash };
      (await api.delete(THEME_PATHS.design, { query })).expectOk();
    });

    const published = await test.step("act: publish", () => publish(api, store));

    await test.step("assert: the theme is published and the store has no designs of its own", async () => {
      published.expectOk();
      expect((await designsOf(api, store.id)).designs).toEqual([]);
    });
  });

  test("a reset returns a design to its published look", async ({ api, arrange }) => {
    const store = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a published design", () => arrange.themeDesigns.publishedDesign(store));
    const changed = await test.step("arrange: unpublished sources and CSS", async () => {
      const saved = await saveColor(api, store.id, design.name, design.sourcesHash);
      const css = designCss(design.name, NEW_COLOR);
      const json = newDesignCss(design.name, saved, css);
      (await api.put(THEME_PATHS.builtCss, { query: { storeId: store.id }, json })).expectOk();
      expect((await designsOf(api, store.id)).designs).toMatchObject([{ status: "changed" }]);
      return saved;
    });

    await test.step("act: reset the design", async () => {
      const query = { storeId: store.id, name: design.name, baseHash: changed };
      (await api.post(THEME_PATHS.reset, { query })).expectOk();
    });

    await test.step("assert: the files and the CSS are the published ones", async () => {
      expect((await designOf(api, store.id, design.name)).files).toEqual(design.files);
      expect((await builtCssOf(api, store.id, design.name)).expectOk().text).toBe(design.css);
      expect((await designsOf(api, store.id)).designs).toMatchObject([{ status: "published" }]);
    });
  });

  test("a changed design is not reset when no version is named", async ({ api, arrange }) => {
    const store = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a published design", () => arrange.themeDesigns.publishedDesign(store));
    await test.step("arrange: unpublished sources", () => saveColor(api, store.id, design.name, design.sourcesHash));

    const refused = await test.step("act: reset the design with no version", () =>
      api.post(THEME_PATHS.reset, { query: { storeId: store.id, name: design.name } }));

    await test.step("assert: the reset is refused and the change stays", async () => {
      expect(refused.status).toBe(428);
      expect((await designOf(api, store.id, design.name)).files).toEqual(designFiles(design.name, NEW_COLOR));
    });
  });

  test("a chosen design is shown after a publication", async ({ api, arrange }) => {
    const store = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a published design", () => arrange.themeDesigns.publishedDesign(store));

    await test.step(`act: choose the built-in design ${OTHER_BUILT_IN_DESIGN}`, async () => {
      const json = { name: OTHER_BUILT_IN_DESIGN };
      (await api.put(THEME_PATHS.choice, { query: { storeId: store.id }, json })).expectOk();
    });
    await test.step("assert: the store still shows its own design", async () => {
      expect((await designsOf(api, store.id)).choice).toMatchObject({
        draft: OTHER_BUILT_IN_DESIGN,
        live: design.name,
      });
    });

    await test.step("act: publish", async () => {
      (await publish(api, store)).expectOk();
    });
    await test.step("assert: the store shows the chosen design", async () => {
      expect((await designsOf(api, store.id)).choice.live).toBe(OTHER_BUILT_IN_DESIGN);
    });
  });

  test("a store cannot choose a design that it does not have", async ({ api, arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design", () => arrange.themeDesigns.design(storeId));

    const refused = await test.step("act: choose an unknown design", () =>
      api.put(THEME_PATHS.choice, { query: { storeId }, json: { name: "sb-unknown" } }));

    await test.step("assert: the choice is refused and stays as it was", async () => {
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.errorJson<ThemeDesignRefusal>())).toContain("sb-unknown");
      expect((await designsOf(api, storeId)).choice.draft).toBe(design.name);
    });
  });

  test("the CSS of a design is public only after publication", async ({ api, http, arrange }) => {
    const store = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design with CSS", () => arrange.themeDesigns.builtDesign(store.id));
    const publicPath = `${THEME_PATHS.publishedCss}/${store.id}/${design.build.cssHash}.css`;

    await test.step("assert: a visitor does not get the draft", async () => {
      expect((await http.get(publicPath)).status).toBe(404);
    });

    await test.step("act: publish", async () => {
      (await publish(api, store)).expectOk();
    });
    await test.step("assert: a visitor gets the CSS as a style sheet", async () => {
      const published = (await http.get(publicPath)).expectOk();
      expect(published.text).toBe(design.css);
      expect(published.headers["content-type"]).toContain("text/css");
      expect((await designsOf(api, store.id)).designs).toMatchObject([{ name: design.name, status: "published" }]);
    });
  });

  test("a change of a published design is not public before the next publication", async ({ api, http, arrange }) => {
    const store = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a published design", () => arrange.themeDesigns.publishedDesign(store));

    const draft = await test.step("act: save new sources and CSS", async () => {
      const sourcesHash = await saveColor(api, store.id, design.name, design.sourcesHash);
      const json = newDesignCss(design.name, sourcesHash, designCss(design.name, NEW_COLOR));
      return (await api.put(THEME_PATHS.builtCss, { query: { storeId: store.id }, json }))
        .expectOk()
        .json<DesignBuild>();
    });

    await test.step("assert: a visitor gets the published CSS and not the draft", async () => {
      const published = await http.get(`${THEME_PATHS.publishedCss}/${store.id}/${design.build.cssHash}.css`);
      expect(published.expectOk().text).toBe(design.css);
      expect((await http.get(`${THEME_PATHS.publishedCss}/${store.id}/${draft.cssHash}.css`)).status).toBe(404);
    });
  });

  test("a design without CSS is not published", async ({ api, arrange }) => {
    const store = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design without CSS", () => arrange.themeDesigns.design(store.id));

    const refused = await test.step("act: publish", () => publish(api, store));

    await test.step("assert: the publication is refused because of the design", async () => {
      expect(refused.status).toBe(400);
      expect(refused.errorJson<ThemeDesignRefusal>().errors).toEqual([expect.stringMatching(/^design:/)]);
      expect((await designsOf(api, store.id)).designs).toMatchObject([{ name: design.name, status: "new" }]);
    });
  });

  test("a publication that sends details without the versions of the drafts is refused", async ({ api, arrange }) => {
    const store = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design with CSS", () => arrange.themeDesigns.builtDesign(store.id));

    const refused = await test.step("act: publish with an empty body", () =>
      api.post(THEME_PATHS.publish, { query: { storeId: store.id, catalogHash: store.catalogHash }, json: {} }));

    await test.step("assert: the publication is refused and the design is not published", async () => {
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.errorJson<ThemeDesignRefusal>())).toContain("expectedVersions");
      expect((await designsOf(api, store.id)).designs).toMatchObject([{ name: design.name, status: "new" }]);
    });
  });

  test("invalid CSS is refused with the line and the reason", async ({ api, arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design with CSS", () => arrange.themeDesigns.builtDesign(storeId));
    const css = `${design.css}\nbody { color: ${NEW_COLOR}; }`;

    const refused = await test.step("act: save CSS whose second line styles the whole page", () =>
      api.put(THEME_PATHS.builtCss, { query: { storeId }, json: newDesignCss(design.name, design.sourcesHash, css) }));

    await test.step("assert: the refusal names the line and the rule", () => {
      expect(refused.status).toBe(400);
      expect(refused.errorJson<ThemeDesignRefusal>().errors).toContainEqual(expect.stringMatching(/^line 2: \S+: \S+/));
    });
    await test.step("assert: the design keeps its CSS", async () => {
      expect((await builtCssOf(api, storeId, design.name)).expectOk().text).toBe(design.css);
    });
  });

  test("CSS built from outdated sources is refused", async ({ api, arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design with CSS", () => arrange.themeDesigns.builtDesign(storeId));
    await test.step("arrange: newer sources", () => saveColor(api, storeId, design.name, design.sourcesHash));

    const refused = await test.step("act: save CSS built from the first sources", () =>
      api.put(THEME_PATHS.builtCss, {
        query: { storeId },
        json: newDesignCss(design.name, design.sourcesHash, designCss(design.name, NEW_COLOR)),
      }));

    await test.step("assert: the CSS is refused and the design keeps its own", async () => {
      expect(refused.status).toBe(409);
      expect((await builtCssOf(api, storeId, design.name)).expectOk().text).toBe(design.css);
    });
  });

  for (const { title, version, status } of [
    { title: "a version that is no longer current", version: { baseHash: OUTDATED_VERSION }, status: 412 },
    { title: "no version", version: {}, status: 428 },
  ]) {
    test(`sources saved with ${title} do not replace newer ones`, async ({ api, arrange }) => {
      const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
      const design = await test.step("arrange: a design", () => arrange.themeDesigns.design(storeId));

      const refused = await test.step(`act: save other sources with ${title}`, () =>
        api.put(THEME_PATHS.sources, {
          query: { storeId },
          json: { name: design.name, files: designFiles(design.name, NEW_COLOR), ...version },
        }));

      await test.step("assert: the save is refused and the design keeps its files", async () => {
        expect(refused.status).toBe(status);
        expect((await designOf(api, storeId, design.name)).files).toEqual(design.files);
      });
    });

    test(`a design is not renamed with ${title}`, async ({ api, arrange }) => {
      const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
      const design = await test.step("arrange: a design", () => arrange.themeDesigns.design(storeId));

      const refused = await test.step(`act: rename the design with ${title}`, () =>
        api.patch(THEME_PATHS.design, {
          query: { storeId },
          json: { name: design.name, title: NEW_TITLE, ...version },
        }));

      await test.step("assert: the renaming is refused and the title stays", async () => {
        expect(refused.status).toBe(status);
        expect((await designsOf(api, storeId)).designs).toMatchObject([{ name: design.name, title: design.title }]);
      });
    });

    test(`a design is not deleted with ${title}`, async ({ api, arrange }) => {
      const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
      const design = await test.step("arrange: a design", () => arrange.themeDesigns.design(storeId));

      const refused = await test.step(`act: delete the design with ${title}`, () =>
        api.delete(THEME_PATHS.design, { query: { storeId, name: design.name, ...version } }));

      await test.step("assert: the deletion is refused and the design stays", async () => {
        expect(refused.status).toBe(status);
        expect((await designsOf(api, storeId)).designs).toMatchObject([{ name: design.name, status: "new" }]);
      });
    });
  }
});

test.describe("store designs (anonymous)", () => {
  test("the designs of a store are not public", async ({ api, arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    await test.step("arrange: a design", () => arrange.themeDesigns.design(storeId));

    await test.step("act and assert: reading the designs is refused", async () => {
      expect((await api.get(THEME_PATHS.designs, { query: { storeId } })).status).toBe(401);
    });
  });
});

test.describe("store designs (user with limited access)", () => {
  test("a user without the theme permission cannot read or change designs", async ({ arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design", () => arrange.themeDesigns.design(storeId));
    const editor = await test.step("arrange: a user who edits only content", () =>
      signedInWith(arrange, storeId, [READ_CONTENT, EDIT_CONTENT]));

    await test.step("act and assert: reading and renaming are refused", async () => {
      expect((await editor.get(THEME_PATHS.designs, { query: { storeId } })).status).toBe(403);
      expect((await rename(editor, storeId, design.name)).status).toBe(403);
    });
  });

  test("a user who may only read designs cannot change them", async ({ arrange }) => {
    const { id: storeId } = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design", () => arrange.themeDesigns.design(storeId));
    const reader = await test.step("arrange: a user who reads designs", () =>
      signedInWith(arrange, storeId, [READ_CONTENT, READ_DESIGNS]));

    await test.step("act and assert: renaming is refused", async () => {
      expect((await rename(reader, storeId, design.name)).status).toBe(403);
    });
    await test.step("assert: the user reads the design as it was", async () => {
      expect((await designsOf(reader, storeId)).designs).toMatchObject([{ name: design.name, title: design.title }]);
    });
  });

  test("a user who edits designs cannot publish without the permission", async ({ arrange }) => {
    const store = await test.step("arrange: a store", () => arrange.themeDesigns.store());
    const design = await test.step("arrange: a design with CSS", () => arrange.themeDesigns.builtDesign(store.id));
    const designer = await test.step("arrange: a user who edits designs", () =>
      signedInWith(arrange, store.id, [READ_CONTENT, READ_DESIGNS, EDIT_CONTENT]));

    await test.step("act and assert: publishing is refused", async () => {
      expect((await publish(designer, store)).status).toBe(403);
    });
    await test.step("assert: the design is not published", async () => {
      expect((await designsOf(designer, store.id)).designs).toMatchObject([{ name: design.name, status: "new" }]);
    });
  });

  test("a user of one store cannot read, change or publish designs of another store", async ({ arrange }) => {
    const [ownStore, otherStore] = await test.step("arrange: two stores", () =>
      Promise.all([arrange.themeDesigns.store(), arrange.themeDesigns.store()]));
    const design = await test.step("arrange: a design in the other store", () =>
      arrange.themeDesigns.builtDesign(otherStore.id));
    const designer = await test.step("arrange: a user with all design permissions in the first store", () =>
      signedInWith(arrange, ownStore.id, [READ_CONTENT, READ_DESIGNS, EDIT_CONTENT, PUBLISH]));
    await test.step("arrange: the user works in the first store", async () => {
      expect((await designsOf(designer, ownStore.id)).designs).toEqual([]);
    });

    await test.step("act and assert: every request to the other store is refused", async () => {
      expect((await designer.get(THEME_PATHS.designs, { query: { storeId: otherStore.id } })).status).toBe(403);
      expect((await rename(designer, otherStore.id, design.name)).status).toBe(403);
      expect((await publish(designer, otherStore)).status).toBe(403);
    });
  });
});

async function designsOf(client: HttpClient, storeId: string): Promise<ThemeDesignList> {
  return (await client.get(THEME_PATHS.designs, { query: { storeId } })).expectOk().json<ThemeDesignList>();
}

async function designOf(client: HttpClient, storeId: string, name: string): Promise<ThemeDesign> {
  return (await client.get(THEME_PATHS.sources, { query: { storeId, name } })).expectOk().json<ThemeDesign>();
}

function builtCssOf(client: HttpClient, storeId: string, name: string): ReturnType<HttpClient["get"]> {
  return client.get(THEME_PATHS.builtCss, { query: { storeId, name } });
}

function rename(client: HttpClient, storeId: string, name: string): ReturnType<HttpClient["patch"]> {
  return client.patch(THEME_PATHS.design, { query: { storeId }, json: { name, title: NEW_TITLE } });
}

function publish(client: HttpClient, { id, catalogHash }: DesignStore): ReturnType<HttpClient["post"]> {
  return client.post(THEME_PATHS.publish, { query: { storeId: id, catalogHash } });
}

async function saveColor(client: HttpClient, storeId: string, name: string, baseHash: string): Promise<string> {
  const json = { name, files: designFiles(name, NEW_COLOR), baseHash };
  const saved = (await client.put(THEME_PATHS.sources, { query: { storeId }, json })).expectOk().json<ThemeDesign>();
  return requireFields(saved, ["sourcesHash"], `The design ${name}`).sourcesHash;
}

async function signedInWith(arrange: Arrange, storeId: string, permissions: readonly string[]): Promise<HttpClient> {
  const { id, name } = await arrange.security.role(permissions);
  const { credentials } = await arrange.security.platformUser({ storeId, roles: [{ id, name }] });
  return arrange.security.signIn(credentials);
}
