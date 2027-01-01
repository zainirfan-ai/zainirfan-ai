import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fontDir = path.resolve(
  __dirname,
  "../../node_modules/@fontsource/jetbrains-mono/files",
);

let regularBuf = null;
let boldBuf = null;

async function loadFonts() {
  if (!regularBuf) {
    regularBuf = await fs.readFile(path.join(fontDir, "jetbrains-mono-latin-400-normal.woff2"));
  }
  if (!boldBuf) {
    boldBuf = await fs.readFile(path.join(fontDir, "jetbrains-mono-latin-700-normal.woff2"));
  }
}

/**
 * Deduplicate characters and always include ASCII space so subset-font produces a clean valid font.
 */
function uniqueChars(text) {
  const set = new Set(Array.from(String(text ?? "")));
  set.add(" ");
  return [...set].sort().join("");
}

/**
 * Returns @font-face CSS with JetBrains Mono subsetted strictly to the characters used by a card.
 */
export async function buildEmbeddedFontCss(regularText, boldText = "") {
  await loadFonts();

  const rules = [];
  const regChars = uniqueChars(regularText);
  if (regChars.length > 0) {
    const subset = await subsetFont(regularBuf, regChars, { targetFormat: "woff2" });
    const b64 = Buffer.from(subset).toString("base64");
    rules.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2');}`,
    );
  }

  if (boldText && String(boldText).trim().length > 0) {
    const boldChars = uniqueChars(boldText);
    const subset = await subsetFont(boldBuf, boldChars, { targetFormat: "woff2" });
    const b64 = Buffer.from(subset).toString("base64");
    rules.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2');}`,
    );
  }

  return rules.join("\n");
}
