// Failures only, in the local console only. Entries hold fixed words, booleans and session
// numbers: error messages are never written, because they can contain page content.
const KNOWN_CAUSES = new Set([
  "AbortError",
  "Error",
  "InvalidStateError",
  "NotAllowedError",
  "NotSupportedError",
  "RangeError",
  "ReferenceError",
  "SecurityError",
  "TypeError",
]);

export function logFailure(event, details) {
  console.warn(`[FVAO] ${event}${details === undefined ? "" : ` ${JSON.stringify(details)}`}`);
}

/** Name of a known kind of error, or "other". */
export function classifyError(error) {
  const name = error?.name;
  return KNOWN_CAUSES.has(name) ? name : "other";
}
