import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { latestPosts, testimonials } from "./homepage-content.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const templatePath = resolve(root, "index.template.html");
const outputPath = resolve(root, "index.html");
const template = await readFile(templatePath, "utf8");
const includePattern = /<!-- include:([a-zA-Z0-9_./-]+) -->/g;
const includes = [...template.matchAll(includePattern)];

if (includes.length === 0) {
  throw new Error("No fragment includes found in index.template.html");
}

let html = template;
for (const [marker, relativePath] of includes) {
  const fragmentPath = resolve(root, relativePath);
  if (!fragmentPath.startsWith(`${root}\\`) && !fragmentPath.startsWith(`${root}/`)) {
    throw new Error(`Fragment path must stay inside the project: ${relativePath}`);
  }
  const fragment = await readFile(fragmentPath, "utf8");
  html = html.replace(marker, () => fragment.trim());
}

if (includePattern.test(html)) {
  throw new Error("Unresolved fragment include found in generated homepage");
}

const json = async (path) => JSON.parse(await readFile(resolve(root, path), "utf8"));
const latest = latestPosts((await json("update/insights/posts.json")).posts);
for (const [marker, value] of Object.entries({
  "<!-- latest-date -->": latest.date,
  "<!-- latest-posts -->": latest.posts,
  "<!-- testimonials -->": testimonials(await json("update/testimonials.json")),
})) {
  if (html.split(marker).length !== 2) throw new Error(`Expected exactly one ${marker} in the homepage`);
  html = html.replace(marker, () => value);
}

await writeFile(outputPath, html);
console.log(`Generated ${outputPath} from ${includes.length} fragments.`);
