// Local console only. Entries are single strings so they can be copied from a remote console.
function format(event, details) {
  return details === undefined ? `[FVAO] ${event}` : `[FVAO] ${event} ${JSON.stringify(details)}`;
}

export function logInfo(event, details) {
  console.info(format(event, details));
}

export function logFailure(event, details) {
  console.warn(format(event, details));
}

/** Name and message of an error, without any URL the message may contain. */
export function describeError(error) {
  const message = String(error?.message ?? error)
    .replace(/[a-z][a-z\d+.-]*:\/\/\S+/gi, "[url]")
    .slice(0, 200);
  return { name: String(error?.name ?? "Unknown"), message };
}
