import aiSystems from "../../vocab/ai_systems.json";
import apiNetwork from "../../vocab/api_network.json";
import architecture from "../../vocab/architecture.json";
import concurrency from "../../vocab/concurrency.json";
import database from "../../vocab/database.json";
import dataTypes from "../../vocab/data_types.json";
import generalVerbs from "../../vocab/general_verbs.json";
import performance from "../../vocab/performance.json";
import promptCraft from "../../vocab/prompt_craft.json";
import refactoringGit from "../../vocab/refactoring_git.json";
import security from "../../vocab/security.json";
import testingDebug from "../../vocab/testing_debug.json";
import uiUx from "../../vocab/ui_ux.json";
import vibeCoding from "../../vocab/vibe_coding.json";
import { VocabEntrySchema, type VocabEntry } from "./types";

const RAW_SEED_FILES: readonly unknown[] = [
  ...aiSystems,
  ...apiNetwork,
  ...architecture,
  ...concurrency,
  ...database,
  ...dataTypes,
  ...generalVerbs,
  ...performance,
  ...promptCraft,
  ...refactoringGit,
  ...security,
  ...testingDebug,
  ...uiUx,
  ...vibeCoding,
];

function validateSeed(rawItems: readonly unknown[]): readonly VocabEntry[] {
  const seen = new Set<string>();
  const validated: VocabEntry[] = [];
  for (const item of rawItems) {
    const entry = VocabEntrySchema.parse(item);
    if (seen.has(entry.id)) {
      throw new Error(`Duplicate seed vocab id: ${entry.id}`);
    }
    seen.add(entry.id);
    validated.push(entry);
  }
  return Object.freeze(validated);
}

export const SEED_VOCAB: readonly VocabEntry[] = validateSeed(RAW_SEED_FILES);
