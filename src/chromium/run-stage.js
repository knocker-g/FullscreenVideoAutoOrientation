/** Runs one stage; a failure is rethrown with the stage name and original cause. */
export function runStage(stage, action) {
  try {
    return action();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`[FVAO] ${stage} failed: ${reason}`, { cause: error });
  }
}
