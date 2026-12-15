import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

import { lstatSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

import { maskSecrets } from "./secret.ts";
import { maskTraceArchive } from "./trace-masking.ts";

/** The options of {@link SecretMaskingReporter}. */
export interface SecretMaskingReporterOptions {
  /** The directories whose text files and trace archives are masked, such as the Allure results directory. */
  readonly dirs: readonly string[];
  /**
   * Masks only the trace of each test, as the test ends, and nothing when the run ends. Such a reporter is listed
   * before the reporters that copy the trace, such as the Allure reporter, so they copy the masked trace.
   */
  readonly traces?: boolean | undefined;
}

const TEXT_EXTENSIONS = new Set([".json", ".txt", ".log", ".md", ".html", ".xml", ".csv", ".yaml", ".yml"]);
const ZIP_EXTENSION = ".zip";

/**
 * Represents a Playwright reporter that masks registered secrets in the text files that the other reporters and the
 * test runner write, such as a password in the title of a `locator.fill` step, and in the trace archives.
 *
 * @remarks
 * - It masks when the run ends, after the reporters listed before it have finished writing, so it is listed last.
 *   Playwright also ends an interrupted run; a run that is killed leaves its files unmasked.
 * - It masks the given directories and the output directory of each project, where Playwright keeps the error context
 *   and the trace of a failed test.
 * - A trace archive is masked with {@link maskTraceArchive}: the registered secrets and the credentials the trace
 *   itself shows, such as the value typed into a password field and the `password` of a request body. With the option
 *   `traces`, the reporter masks the trace of each test as the test ends, and nothing else: listed before the Allure
 *   reporter, it masks the trace before that reporter copies it.
 * - Screenshots and videos are not masked.
 * - Symbolic links are not followed, so a link that points nowhere or back up the tree does not stop the masking.
 * - It knows the secrets registered in the main process of the run, such as those of the environment that the
 *   Playwright config parses, and those it finds in the traces, but not the other secrets that a test creates in its
 *   worker.
 * - {@link defaultReporters} adds it twice: with `traces` before the Allure reporter, and after it for the files.
 *   Playwright loads it by the path of this module, through its default export.
 */
export default class SecretMaskingReporter implements Reporter {
  readonly #dirs: string[];
  readonly #tracesOnly: boolean;

  /**
   * Creates the reporter.
   *
   * @param options - The directories to mask besides the output directories of the projects, and whether to mask only
   * the trace of each test as it ends.
   */
  constructor(options: SecretMaskingReporterOptions) {
    this.#dirs = [...options.dirs];
    this.#tracesOnly = options.traces === true;
  }

  /**
   * Adds the output directory of each project to the directories to mask.
   *
   * @param config - The configuration of the run.
   */
  onBegin(config: { readonly projects: readonly { readonly outputDir: string }[] }): void {
    this.#dirs.push(...config.projects.map((project) => project.outputDir));
  }

  /**
   * With the option `traces`, masks the trace archives a test attached.
   *
   * @param _test - The test.
   * @param result - The result of the test, with its attachments.
   */
  onTestEnd(_test: TestCase, result: TestResult): void {
    if (!this.#tracesOnly) {
      return;
    }
    for (const attachment of result.attachments) {
      if (attachment.path !== undefined && extname(attachment.path).toLowerCase() === ZIP_EXTENSION) {
        maskTraceArchive(attachment.path);
      }
    }
  }

  /** Masks the registered secrets in the text files and the trace archives of the directories. */
  onEnd(): void {
    if (this.#tracesOnly) {
      return;
    }
    for (const dir of new Set(this.#dirs)) {
      maskDirectory(dir);
    }
  }

  /**
   * Tells Playwright that the reporter writes nothing to the console.
   *
   * @returns `false`.
   */
  printsToStdio(): boolean {
    return false;
  }
}

function maskDirectory(dir: string): void {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const path = join(dir, name);
    const entry = lstatSync(path);
    if (entry.isDirectory()) {
      maskDirectory(path);
    } else if (entry.isFile() && TEXT_EXTENSIONS.has(extname(name).toLowerCase())) {
      maskFile(path);
    } else if (entry.isFile() && extname(name).toLowerCase() === ZIP_EXTENSION) {
      maskTraceArchive(path);
    }
  }
}

function maskFile(path: string): void {
  const text = readFileSync(path, "utf8");
  const masked = maskSecrets(text);
  if (masked !== text) {
    writeFileSync(path, masked);
  }
}
