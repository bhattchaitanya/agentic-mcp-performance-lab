import { access, readFile } from "node:fs/promises";
import path from "node:path";

const blogPath = path.join(process.cwd(), "BLOG.md");
const blog = await readFile(blogPath, "utf8");
const imagePaths = Array.from(
  blog.matchAll(/!\[[^\]]*]\((assets\/[^)]+)\)/g),
  (match) => match[1],
);

if (imagePaths.length < 10) {
  throw new Error(`Visual blog expected at least 10 images; found ${imagePaths.length}`);
}

for (const imagePath of imagePaths) {
  await access(path.join(process.cwd(), imagePath));
}

console.log(
  `Verified ${imagePaths.length} visual assets in ${blogPath}. ` +
    "BLOG.md is the hand-edited, evidence-backed source of truth.",
);
