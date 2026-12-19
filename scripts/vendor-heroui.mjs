// Keep the Python-only Pages build independent of Node and external CDNs.
// Regenerate with npm run ui:styles when upgrading @heroui/styles.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const path = dirname(createRequire(import.meta.url).resolve("@heroui/styles/package.json"));
const read = file => readFileSync(join(path, file), "utf8");
const { version } = JSON.parse(read("package.json"));
const css = read("dist/heroui.min.css");

// Only the light theme and components used by the study site. Omit preflight
// so native details, print styles, and embedded figures retain their behavior.
function section(from, to) {
  const start = css.indexOf(from);
  const end = css.indexOf(to, start);
  const rules = css.slice(start, end);
  if (start < 0 || end < 0 || rules.split("{").length !== rules.split("}").length) {
    throw new Error("Check HeroUI component boundaries for " + from);
  }
  return rules;
}
const dark = css.indexOf(".dark,[data-theme=dark]");
if (dark < 0) throw new Error("Check HeroUI theme boundaries");
const theme = css.slice(0, dark);
const declarations = Array.from(theme.matchAll(/:root(?:,:host|,\.light,[^{}]+)\{([^{}]+)\}/g), match => match[1]);
const tokens = declarations.join(";\n");
for (const key of ["--accent:", "--foreground:", "--surface:", "--radius:", "--spacing:"]) {
  if (!tokens.includes(key)) throw new Error("Missing HeroUI token " + key);
}
const output = [
  `/*! @heroui/styles ${version} • Light theme and component extracts from heroui.min.css\n${read("LICENSE")}\n*/`,
  css.split("\n")[0],
  "@layer heroui {",
  `:root {\n${tokens}\n}`,
  section(".button{isolation:isolate", ".button-group{"),
  section(".card{gap:calc(var(--spacing)", ".header{"),
  section(".chip{align-items:center", ".table-root{"),
  "}",
];
writeFileSync(new URL("../principle_catalog/static/heroui.css", import.meta.url), output.join("\n") + "\n");
