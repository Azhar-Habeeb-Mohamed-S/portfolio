import { cp, mkdir, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const output = resolve(root, "dist");
const publicFiles = [
  "index.html",
  "styles.css",
  "fonts.css",
  "responsive-spacing.css",
  "script.js",
  "supabase-config.js",
  "elevenlabs-loader.js",
  "fonts",
  "images",
];

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const item of publicFiles) {
  await cp(resolve(root, item), resolve(output, item), { recursive: true });
}

const indexPath = resolve(output, "index.html");
let html = await readFile(indexPath, "utf8");

const embedScript =
  /\s*<script\s+src="https:\/\/unpkg\.com\/@elevenlabs\/convai-widget-embed"\s+async><\/script>/i;
const widgetElement = /\s*<elevenlabs-convai\b[^>]*>\s*<\/elevenlabs-convai>/i;

if (!embedScript.test(html) || !widgetElement.test(html)) {
  throw new Error("Could not find the existing ElevenLabs embed and widget in index.html");
}

html = html.replace(embedScript, "").replace(widgetElement, "");
html = html.replace("</body>", '  <script src="elevenlabs-loader.js" defer></script>\n  </body>');
await import("node:fs/promises").then(({ writeFile }) => writeFile(indexPath, html));
