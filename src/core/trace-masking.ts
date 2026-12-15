import { readFileSync, writeFileSync } from "node:fs";

import { maskSecrets, SECRET_MIN_LENGTH, Secret } from "./secret.ts";
import { readZip, writeZip } from "./zip-archive.ts";

const TRACE_ENTRY = /\.trace$/;
const BINARY_ENTRY = /\.(jpe?g|png|webp|gif|webm|mp4|woff2?|ttf|zip)$/i;
const CREDENTIAL_KEYS =
  "password|passwd|newPassword|oldPassword|currentPassword|confirmPassword|client_secret|clientSecret|access_token|accessToken|refresh_token|refreshToken|id_token|idToken|api_key|apiKey";
const CREDENTIAL_HEADERS = `authorization|proxy-authorization|cookie|set-cookie|x-api-key|api_key|${CREDENTIAL_KEYS}`;
const JSON_FIELD = new RegExp(`"(?:${CREDENTIAL_KEYS})"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "gi");
const NESTED_JSON_FIELD = new RegExp(`\\\\"(?:${CREDENTIAL_KEYS})\\\\"\\s*:\\s*\\\\"((?:(?!\\\\").)*)\\\\"`, "gi");
const NAME_VALUE = new RegExp(
  `"name"\\s*:\\s*"(?:${CREDENTIAL_HEADERS})"\\s*,\\s*"value"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`,
  "gi",
);
const FORM_FIELD = new RegExp(`(?:^|[&?"\\s])(?:${CREDENTIAL_KEYS})=([^&"\\\\\\s]+)`, "gi");
const PASSWORD_INPUT = /\{[^{}]*"type"\s*:\s*"password"[^{}]*\}/gi;
const INPUT_VALUE = /"__playwright_value_"\s*:\s*"((?:[^"\\]|\\.)*)"/;
const COOKIE_OBJECT = /\{[^{}]*"domain"\s*:[^{}]*\}/g;
const COOKIE_VALUE = /"value"\s*:\s*"((?:[^"\\]|\\.)*)"/;
const AUTH_SCHEME = /^(?:Bearer|Basic|Digest|Negotiate|Token)\s+/i;
const MIN_COOKIE_LENGTH = 16;

/**
 * Masks the secrets that a Playwright trace archive holds, in place: the registered secrets ({@link maskSecrets}) and
 * the credentials the trace itself shows, which this function registers first.
 *
 * @remarks
 * - A trace keeps the values a test sent and typed, whether or not they were secrets: the parameters and title of each
 *   action (`Fill "<value>"`), the request bodies and headers of the browser and of API requests, the storage state of
 *   a new context, and, in every DOM snapshot, the value of every input field.
 * - Besides the registered secrets, it masks each value it finds in the trace as a credential: the value of a password
 *   field in a DOM snapshot, so a password typed with `locator.fill` is masked wherever it appears; a JSON or form
 *   field such as `password`, `client_secret`, `access_token` or `refresh_token`, unless its value holds whitespace,
 *   as a label of a frontend's translations does (`"password": "Password"`); an `Authorization`, `Cookie` or
 *   `Set-Cookie` header, and its token after the scheme; and a cookie of a storage state with a value of at least 16
 *   characters. It registers each of them as a {@link Secret}, so it is also masked in the other files of the run.
 * - A value is replaced where it stands as a whole token, as {@link maskSecrets} does. A value typed into a field that
 *   is not a password field, and a secret created in a worker and sent in no field above, is not masked.
 * - Screenshots and videos are not changed.
 *
 * @param path - The path of the archive, such as `trace.zip` of a test's output directory.
 * @returns `true` if the archive was rewritten; `false` if it held nothing to mask, is missing or is not an archive
 * this function can read.
 */
export function maskTraceArchive(path: string): boolean {
  let archive: Buffer;
  try {
    archive = readFileSync(path);
  } catch {
    return false;
  }
  const entries = readZip(archive);
  if (entries === undefined || !entries.some((entry) => TRACE_ENTRY.test(entry.name))) {
    return false;
  }
  const texts = entries.map((entry) => (BINARY_ENTRY.test(entry.name) ? undefined : textOf(entry.data)));
  for (const text of texts) {
    if (text !== undefined) {
      registerCredentials(text);
    }
  }
  let changed = false;
  const masked = entries.map((entry, index) => {
    const text = texts[index];
    const result = text === undefined ? text : maskSecrets(text);
    if (text === undefined || result === text || result === undefined) {
      return entry;
    }
    changed = true;
    return { name: entry.name, data: Buffer.from(result, "utf8") };
  });
  if (changed) {
    writeFileSync(path, writeZip(masked));
  }
  return changed;
}

/**
 * Registers as secrets the credential values a text of a trace shows, as {@link maskTraceArchive} describes them.
 *
 * @param text - A text entry of a trace, such as its `.trace` or `.network` file or a request body.
 */
export function registerCredentials(text: string): void {
  for (const match of text.matchAll(JSON_FIELD)) {
    registerGuess(jsonText(match[1]));
  }
  for (const match of text.matchAll(NESTED_JSON_FIELD)) {
    registerGuess(jsonText(jsonText(match[1])));
  }
  for (const match of text.matchAll(NAME_VALUE)) {
    const value = jsonText(match[1]);
    register(value);
    register(value?.replace(AUTH_SCHEME, ""));
  }
  for (const match of text.matchAll(FORM_FIELD)) {
    registerGuess(formText(match[1]));
  }
  for (const [input] of text.matchAll(PASSWORD_INPUT)) {
    register(jsonText(INPUT_VALUE.exec(input)?.[1]));
  }
  for (const [cookie] of text.matchAll(COOKIE_OBJECT)) {
    const value = jsonText(COOKIE_VALUE.exec(cookie)?.[1]);
    if (value !== undefined && value.length >= MIN_COOKIE_LENGTH) {
      register(value);
    }
  }
}

function register(value: string | undefined): void {
  if (value !== undefined && value.trim().length >= SECRET_MIN_LENGTH) {
    Secret.of(value);
  }
}

/** Registers a value found only under a credential's name, when it is likely a credential. */
function registerGuess(value: string | undefined): void {
  if (value !== undefined && isLikelyCredential(value)) {
    register(value);
  }
}

/**
 * Whether a value found only under a credential's name in a trace is a credential, not text the page shows: a
 * frontend's translations hold `"password": "Password"`, and a value registered here is masked in every file of the run.
 * Text with whitespace is a label; a passphrase typed into a password field is still registered from that field.
 */
function isLikelyCredential(value: string): boolean {
  return !/\s/.test(value.trim());
}

function textOf(data: Buffer): string | undefined {
  const text = data.toString("utf8");
  return Buffer.byteLength(text, "utf8") === data.length && !text.includes("�") ? text : undefined;
}

function jsonText(raw: string | undefined): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(`"${raw}"`);
    return typeof value === "string" ? value : undefined;
  } catch {
    return raw;
  }
}

function formText(raw: string | undefined): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  try {
    return decodeURIComponent(raw.replaceAll("+", " "));
  } catch {
    return raw;
  }
}
