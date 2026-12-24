import { classifyError } from "./diagnostics.js";

/** Runs one stage; a failure is rethrown with the stage and the kind of error only. */
export function runStage(stage, action) {
  try {
    return action();
  } catch (error) {
    throw new Error(`[FVAO] ${stage} failed: ${classifyError(error)}`);
  }
}
