import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

const NAME = "Fullscreen Video Auto Orientation";
const LANGUAGES = ["en", "ja"];
const source = new URL("../assets/_locales/", import.meta.url);
const dist = new URL("../dist/chromium/", import.meta.url);
// A fatal decoder rejects anything that is not UTF-8.
const readText = async (url) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await readFile(url));

const manifest = JSON.parse(await readText(new URL("manifest.json", dist)));
const locales = Object.fromEntries(
  await Promise.all(
    LANGUAGES.map(async (language) => [
      language,
      JSON.parse(await readText(new URL(`_locales/${language}/messages.json`, dist))),
    ]),
  ),
);

/** Lists what is wrong with the messages and the manifest's references to them. */
function findProblems(manifest, locales) {
  const problems = [];
  const used = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((match) => match[1]);
  const fallback = locales[manifest.default_locale];
  if (!fallback) return ["default_locale has no messages"];
  for (const [language, messages] of Object.entries(locales)) {
    for (const key of new Set([...used, ...Object.keys(fallback), ...Object.keys(messages)])) {
      if (!Object.hasOwn(messages, key)) problems.push(`${language}: ${key} is missing`);
      else if (!messages[key].message?.trim()) problems.push(`${language}: ${key} is empty`);
      if (!used.includes(key)) problems.push(`${language}: ${key} is unused`);
    }
    // Chrome limits the description to 132 characters.
    if (messages.description?.message?.length > 132) problems.push(`${language}: description is too long`);
    if (!messages.actionTitle?.message?.startsWith(`${NAME} — `)) problems.push(`${language}: product name changed`);
  }
  return problems;
}

test("English is the default, and the manifest refers to the translated texts", () => {
  assert.equal(manifest.default_locale, "en");
  assert.equal(manifest.name, NAME, "the product name is not translated");
  assert.equal(manifest.description, "__MSG_description__");
  assert.equal(manifest.action.default_title, "__MSG_actionTitle__");
});

test("every message is present, filled in, used and within the limits", () => {
  assert.deepEqual(findProblems(manifest, locales), []);
});

test("the texts are the approved ones", () => {
  const texts = Object.fromEntries(
    LANGUAGES.map((language) => [language, Object.values(locales[language]).map(({ message }) => message)]),
  );
  assert.deepEqual(texts, {
    en: [
      "Choose the better screen orientation for fullscreen video on devices and browsers that support orientation lock.",
      "Fullscreen Video Auto Orientation — Toggle automatic rotation",
    ],
    ja: [
      "全画面動画が大きく映る向きに画面を固定し、終了時に解除します。画面の向きの固定に対応した端末とブラウザが必要です。",
      "Fullscreen Video Auto Orientation — 自動回転のON/OFFを切り替え",
    ],
  });
});

test("the output holds exactly the source messages", async () => {
  const files = LANGUAGES.flatMap((language) => [language, `${language}/messages.json`]).sort();
  for (const dir of [source, new URL("_locales/", dist)]) {
    const found = await readdir(dir, { recursive: true });
    assert.deepEqual(found.map((name) => name.replaceAll("\\", "/")).sort(), files);
  }
  for (const language of LANGUAGES) {
    const name = `${language}/messages.json`;
    const text = await readText(new URL(name, source));
    assert.notEqual(text.charCodeAt(0), 0xfeff, "no byte order mark");
    assert.equal(await readText(new URL(`_locales/${name}`, dist)), text);
  }
});

// Each fault must be reported, so that the check above is known to work.
for (const [fault, change, expected] of [
  ["a missing default language", ({ locales }) => delete locales.en, "default_locale has no messages"],
  ["a missing translation", ({ locales }) => delete locales.ja.actionTitle, "ja: actionTitle is missing"],
  ["an empty text", ({ locales }) => (locales.ja.description.message = " "), "ja: description is empty"],
  ["an undefined reference", ({ manifest }) => (manifest.action.default_title = "__MSG_other__"), "en: other is missing"],
  ["an unused message", ({ locales }) => (locales.ja.extra = { message: "x" }), "ja: extra is unused"],
  ["a long description", ({ locales }) => (locales.en.description.message = "x".repeat(133)), "en: description is too long"],
  ["a translated product name", ({ locales }) => (locales.ja.actionTitle.message = "全画面 — x"), "ja: product name changed"],
]) {
  test(`the message check reports ${fault}`, () => {
    const copy = structuredClone({ manifest, locales });
    change(copy);
    assert.ok(findProblems(copy.manifest, copy.locales).includes(expected));
  });
}
