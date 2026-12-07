import { test } from "@playwright/test";

import { errorMessage } from "@/core";

/** The removal actions of one test, which run after it, last first. */
export interface UndoList {
  /**
   * Registers an action that removes data after the test.
   *
   * @param description - What the action removes, the title of its `cleanup:` step.
   * @param action - The removal.
   */
  readonly later: (description: string, action: () => Promise<unknown>) => void;
  /**
   * Runs the registered actions, last first, each as a `cleanup:` step. Every action runs, even after one fails.
   *
   * @throws {Error} An action failed, with the failures of all of them.
   */
  readonly cleanUp: () => Promise<void>;
}

/**
 * Returns an empty list of removal actions, for a test suite's `arrange` fixture.
 *
 * @example
 * arrange: async ({ signIn, store }, use) => {
 *   const undo = createUndoList();
 *   await use(createArrange({ signIn, store, later: undo.later }));
 *   await undo.cleanUp();
 * },
 *
 * @returns The list.
 */
export function createUndoList(): UndoList {
  const actions: { readonly description: string; readonly action: () => Promise<unknown> }[] = [];

  async function cleanUp(): Promise<void> {
    const failures: string[] = [];
    for (const { description, action } of actions.splice(0).reverse()) {
      try {
        await test.step(`cleanup: ${description}`, action);
      } catch (error) {
        failures.push(`${description}: ${errorMessage(error)}`);
      }
    }
    if (failures.length > 0) {
      throw new Error(`Cleanup failed:\n${failures.join("\n")}`);
    }
  }

  return {
    later: (description, action) => {
      actions.push({ description, action });
    },
    cleanUp,
  };
}
