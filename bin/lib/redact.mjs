const MASK = "***";
const BEFORE = "(?<![A-Za-z0-9_-])";
const AFTER = "(?![A-Za-z0-9_-])";

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function withoutCredentials(url) {
  return String(url).replace(/^([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^/?#\s]*@/, `$1${MASK}@`);
}

export function maskSecrets(text, secrets) {
  let result = text;
  for (const secret of secrets) {
    if (typeof secret !== "string" || secret === "") {
      continue;
    }
    result = result.replace(new RegExp(`${BEFORE}${escapeRegExp(secret)}${AFTER}`, "g"), MASK);
  }
  return result;
}
