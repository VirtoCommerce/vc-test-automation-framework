const COMMENT = /<!--[\s\S]*?-->/g;
const SECTION_HEADING = /^## (\S.*?)\s*$/;
const ENTRY_HEADING = /^### (\S.*?)\s*$/;
const RESTATED_HEADING = /^#### (\S.*?)\s*$/;

/** The heading of the section that holds amendment entries, `## Amendments`. */
export const AMENDMENTS_HEADING = /^amendment/i;
/** One approval line: `Approved: <who>, <YYYY-MM-DD>`, optionally ending `(relayed: "<the person's words>")`. */
export const APPROVAL_LINE = /^Approved:\s*([^,\s][^,]*),\s*\d{4}-\d{2}-\d{2}(?:\s+\(relayed: "[^\n]+"\))?\s*$/;
/** {@link APPROVAL_LINE} anywhere in a text of several lines. */
export const APPROVAL = new RegExp(APPROVAL_LINE.source, "m");
/** The sections an approved amendment may restate; the source, the approval and the amendments stay as written. */
export const AMENDABLE_SECTIONS = [
  "Scope",
  "Out of scope",
  "Existing coverage",
  "Cases",
  "Stand needs",
  "Preconditions",
  "Building blocks",
  "Platform defects",
  "Verification",
  "Not buildable yet",
  "Observed only",
] as const;

/** A `## <heading>` section of a contract and the lines under it. */
export type Section = { heading: string; lines: string[] };

/** A `### <title>` entry of `## Amendments` and the lines under it. */
export type AmendmentEntry = { title: string; body: string[] };

/** The text without `<!-- -->` comments, which hold the template's instructions and its commented-out sections. */
export function withoutComments(markdown: string): string {
  return markdown.replace(COMMENT, "");
}

/** The `## ` sections of a markdown text in order; the lines before the first heading belong to none. */
export function parseSections(markdown: string): Section[] {
  const sections: Section[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    const heading = SECTION_HEADING.exec(line);
    if (heading?.[1] !== undefined) {
      sections.push({ heading: heading[1], lines: [] });
    } else {
      sections.at(-1)?.lines.push(line);
    }
  }
  return sections;
}

/** The `### ` entries of an amendments section, and the lines outside every entry. */
export function amendmentEntries(lines: string[]): { entries: AmendmentEntry[]; outside: string[] } {
  const entries: AmendmentEntry[] = [];
  const outside: string[] = [];
  for (const line of lines) {
    const heading = ENTRY_HEADING.exec(line);
    if (heading?.[1] !== undefined) {
      entries.push({ title: heading[1], body: [] });
    } else {
      (entries.at(-1)?.body ?? outside).push(line);
    }
  }
  return { entries, outside };
}

/** Every amendment entry of the contract, in the order written. */
export function allAmendments(sections: Section[]): AmendmentEntry[] {
  return sections
    .filter(({ heading }) => AMENDMENTS_HEADING.test(heading))
    .flatMap(({ lines }) => amendmentEntries(lines).entries);
}

/** The amendment entries that carry their approval line, in the order written; an entry without one does not count. */
export function approvedAmendments(sections: Section[]): AmendmentEntry[] {
  return allAmendments(sections).filter((entry) => APPROVAL.test(entry.body.join("\n")));
}

/**
 * The sections an amendment entry restates: each `#### <section>` subheading holds that section's whole new text, up
 * to the next subheading or the entry's approval line. The entry's reason is written before its first subheading.
 */
export function restatedSections(entry: AmendmentEntry): Section[] {
  const restated: Section[] = [];
  let current: Section | undefined;
  for (const line of entry.body) {
    const heading = RESTATED_HEADING.exec(line);
    if (heading?.[1] !== undefined) {
      current = { heading: heading[1], lines: [] };
      restated.push(current);
    } else if (APPROVAL_LINE.test(line)) {
      current = undefined;
    } else {
      current?.lines.push(line);
    }
  }
  return restated;
}

function isAmendable(heading: string): boolean {
  return (AMENDABLE_SECTIONS as readonly string[]).includes(heading);
}

/**
 * The effective contract's sections: the base sections with each section an approved amendment restates replaced by
 * its new text, the amendments applied in the order written, so the later of two wins. A restated section the base
 * does not have is added before `## Amendments`. An unapproved amendment, and a restatement of a section that is not
 * amendable, change nothing.
 */
export function effectiveSections(sections: Section[]): Section[] {
  const effective = sections.map((section) => ({ heading: section.heading, lines: [...section.lines] }));
  for (const entry of approvedAmendments(sections)) {
    for (const restated of restatedSections(entry).filter(({ heading }) => isAmendable(heading))) {
      const existing = effective.find(({ heading }) => heading === restated.heading);
      if (existing !== undefined) {
        existing.lines = [...restated.lines];
        continue;
      }
      const amendments = effective.findIndex(({ heading }) => AMENDMENTS_HEADING.test(heading));
      effective.splice(amendments < 0 ? effective.length : amendments, 0, {
        heading: restated.heading,
        lines: [...restated.lines],
      });
    }
  }
  return effective;
}

/**
 * The text of the effective contract, see {@link effectiveSections}, without comments. Every check that reads a
 * section reads this text, never the base alone; applying it twice gives the same text.
 */
export function effectiveContract(markdown: string): string {
  const text = withoutComments(markdown);
  const lines = text.split(/\r?\n/);
  const first = lines.findIndex((line) => SECTION_HEADING.test(line));
  const preamble = first < 0 ? lines : lines.slice(0, first);
  const body = effectiveSections(parseSections(text)).flatMap(({ heading, lines: sectionLines }) => [
    `## ${heading}`,
    ...sectionLines,
  ]);
  return [...preamble, ...body].join("\n");
}
