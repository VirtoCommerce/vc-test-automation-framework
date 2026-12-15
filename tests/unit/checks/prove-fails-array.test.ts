import { expect, test } from "@playwright/test";

import { mutateAssertion } from "../../../.claude/checks/prove-fails.mts";

const LINE = 3;

function specWith(assertion: string): string {
  return [
    'import { expect, test } from "@playwright/test";',
    'test("t", async ({ page }) => {',
    `  ${assertion}`,
    "});",
    "",
  ].join("\n");
}

function mutatedOf(assertion: string): string {
  return mutateAssertion(specWith(assertion), LINE).mutated.trim();
}

/** The value the expected argument of `matcher` in `line` has when the test runs, with the names of `scope` in scope. */
function expectedValue(line: string, matcher: string, scope: Readonly<Record<string, unknown>>): unknown {
  const start = line.indexOf(`.${matcher}(`) + matcher.length + 2;
  const argument = line.slice(start, line.lastIndexOf(")"));
  return new Function(...Object.keys(scope), `return ${argument};`)(...Object.values(scope));
}

function evaluated(mutated: string, matcher: string, name: string, value: unknown): unknown {
  return expectedValue(mutated, matcher, { [name]: value });
}

test.describe("mutateAssertion: a reference that holds an array stays an array", () => {
  for (const [assertion, matcher, name] of [
    ["await expect(settingsMenu.items).toContainText(SETTINGS_PANEL.items);", "toContainText", "SETTINGS_PANEL"],
    ["await expect(labels).toHaveText(LABELS);", "toHaveText", "LABELS"],
    ["expect(names).toEqual(list);", "toEqual", "list"],
    ["expect(names).toStrictEqual(list);", "toStrictEqual", "list"],
  ] as const) {
    test(`breaks ${assertion} into the array with one more element`, () => {
      const mutated = mutatedOf(assertion);
      const holder = name === "SETTINGS_PANEL" ? { items: ["Profile", "Orders"] } : ["Profile", "Orders"];

      expect(mutated).toContain("Array.isArray");
      expect(evaluated(mutated, matcher, name, holder)).toEqual(["Profile", "Orders", "__mutated__"]);
    });
  }

  test("an empty array gets the one element", () => {
    const mutated = mutatedOf("await expect(labels).toHaveText(LABELS);");

    expect(evaluated(mutated, "toHaveText", "LABELS", [])).toEqual(["__mutated__"]);
  });

  test("a text under a text matcher still gets __mutated__ appended", () => {
    const mutated = mutatedOf("await expect(title).toHaveText(expected.title);");

    expect(evaluated(mutated, "toHaveText", "expected", { title: "Cart" })).toBe("Cart__mutated__");
  });

  test("a value under toEqual that is no array is put in one", () => {
    const mutated = mutatedOf("expect(body).toEqual(expected);");

    expect(evaluated(mutated, "toEqual", "expected", { id: 1 })).toEqual([{ id: 1 }]);
  });

  test("the reference is evaluated once, where it stood", () => {
    let reads = 0;
    const holder = {
      get items(): string[] {
        reads += 1;
        return ["Profile"];
      },
    };
    const mutated = mutatedOf("await expect(menu).toHaveText(panel.items);");

    expect(evaluated(mutated, "toHaveText", "panel", holder)).toEqual(["Profile", "__mutated__"]);
    expect(reads).toBe(1);
  });

  test("toBe keeps its reference in an array, as before", () => {
    expect(mutatedOf("expect(text).toBe(expected);")).toBe("expect(text).toBe([expected]);");
  });

  test("a count keeps its plus one", () => {
    expect(mutatedOf("await expect(rows).toHaveCount(ROWS.length);")).toBe(
      "await expect(rows).toHaveCount((ROWS.length) + 1);",
    );
  });
});

test.describe("mutateAssertion: an array literal of names gets one more element", () => {
  for (const [assertion, mutated] of [
    [
      "await expect(settingsMenu.items).toContainText([...SETTINGS_PANEL.items]);",
      'await expect(settingsMenu.items).toContainText([...SETTINGS_PANEL.items, "__mutated__"]);',
    ],
    [
      "await expect(labels).toHaveText([first, second.label]);",
      'await expect(labels).toHaveText([first, second.label, "__mutated__"]);',
    ],
    [
      "await expect(labels).toHaveText([...LABELS] as const);",
      'await expect(labels).toHaveText([...LABELS, "__mutated__"] as const);',
    ],
    ["expect(names).toEqual([...list, extra]);", 'expect(names).toEqual([...list, extra, "__mutated__"]);'],
    ["expect(names).toEqual([...list,]);", 'expect(names).toEqual([...list, "__mutated__",]);'],
    ["expect(names).toEqual([]);", 'expect(names).toEqual(["__mutated__"]);'],
    [
      "expect(names).toEqual(expect.arrayContaining([...list]));",
      'expect(names).toEqual(expect.arrayContaining([...list, "__mutated__"]));',
    ],
  ] as const) {
    test(`breaks ${assertion}`, () => {
      expect(mutatedOf(assertion)).toBe(mutated);
    });
  }

  test("an array literal of texts under a text matcher changes its first text", () => {
    expect(mutatedOf('await expect(labels).toHaveText(["Profile", "Orders"]);')).toBe(
      'await expect(labels).toHaveText(["Profile__mutated__", "Orders"]);',
    );
  });

  test("a literal among names is changed, not appended to", () => {
    expect(mutatedOf('expect(names).toEqual([...list, "Orders"]);')).toBe(
      'expect(names).toEqual([...list, "Orders__mutated__"]);',
    );
  });

  for (const assertion of [
    "expect(names).toEqual([...list.map((item) => item.name)]);",
    "expect(names).toEqual([labelOf(first)]);",
    "expect(names).toEqual([first, , second]);",
    "expect(names).toEqual(expect.objectContaining({ items: [...list] }));",
    "await expect(labels).toHaveValue([...LABELS]);",
  ]) {
    test(`refuses ${assertion}`, () => {
      expect(() => mutateAssertion(specWith(assertion), LINE)).toThrow(/has no assertion it can change/);
    });
  }
});

test.describe("mutateAssertion: a type cast is looked through", () => {
  for (const [assertion, mutated] of [
    [
      'expect(names).toEqual(["Profile", "Orders"] as const);',
      'expect(names).toEqual(["Profile__mutated__", "Orders"] as const);',
    ],
    [
      'expect(names).toEqual([labelOf(first), "Orders"] as const);',
      'expect(names).toEqual([labelOf(first), "Orders__mutated__"] as const);',
    ],
    ["expect(rows).toEqual([{ id: 1 } as Row]);", "expect(rows).toEqual([{ id: 2 } as Row]);"],
    [
      'expect(body).toMatchObject({ name: "Cart" } satisfies Body);',
      'expect(body).toMatchObject({ name: "Cart__mutated__" } satisfies Body);',
    ],
  ] as const) {
    test(`breaks ${assertion}`, () => {
      expect(mutatedOf(assertion)).toBe(mutated);
    });
  }
});

test.describe("mutateAssertion: the matcher passes on the original and fails on the mutated array", () => {
  const actual = ["Profile", "Orders"];
  const scope = { expect, list: actual };
  const matchers = {
    toEqual: (value: unknown) => expect(actual).toEqual(value),
    toStrictEqual: (value: unknown) => expect(actual).toStrictEqual(value),
  };

  for (const [assertion, matcher] of [
    ["expect(names).toEqual(list);", "toEqual"],
    ["expect(names).toStrictEqual(list);", "toStrictEqual"],
    ["expect(names).toEqual([...list]);", "toEqual"],
    ["expect(names).toStrictEqual([...list]);", "toStrictEqual"],
    ["expect(names).toEqual(expect.arrayContaining([...list]));", "toEqual"],
  ] as const) {
    test(assertion, () => {
      const check = matchers[matcher];

      expect(() => check(expectedValue(assertion, matcher, scope))).not.toThrow();
      expect(() => check(expectedValue(mutatedOf(assertion), matcher, scope))).toThrow();
    });
  }
});
