// Renders the app icons (PWA, Android and Play Store) and the Play feature graphic from assets/*.svg.
// Usage: node scripts/generate-icons.mjs  — commit the files it writes to public/icons/.
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// sharp is a dependency of Next.js; reuse it instead of adding another one.
const require = createRequire(createRequire(import.meta.url).resolve("next/package.json"));
const sharp = require("sharp");

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, "public", "icons");
await mkdir(out, { recursive: true });

const jobs = [
  // Maskable: full-bleed background, Android crops it to its own shape.
  { src: "app-icon.svg", file: "maskable-192.png", size: 192 },
  { src: "app-icon.svg", file: "maskable-512.png", size: 512 },
  // "any": rounded square, shown as is (install dialog, desktop).
  { src: "app-icon-rounded.svg", file: "icon-192.png", size: 192 },
  { src: "app-icon-rounded.svg", file: "icon-512.png", size: 512 },
  { src: "app-icon-rounded.svg", file: "apple-touch-icon.png", size: 180, flatten: true },
  // Play Store listing icon: 512×512 PNG, square (Play rounds the corners).
  { src: "app-icon.svg", file: "play-store-512.png", size: 512 },
];

for (const job of jobs) {
  let image = sharp(path.join(root, "assets", job.src), { density: 384 }).resize(
    job.size,
    job.size,
  );
  if (job.flatten) image = image.flatten({ background: "#1f7a7a" });
  await image.png({ compressionLevel: 9 }).toFile(path.join(out, job.file));
  console.log(`icons/${job.file}`);
}

// Google Play feature graphic: 1024×500, no transparency. Lives with the rest of the listing.
const listing = path.join(root, "..", "..", "docs", "google-play");
await mkdir(listing, { recursive: true });
await sharp(path.join(root, "assets", "feature-graphic.svg"), { density: 144 })
  .resize(1024, 500)
  .flatten({ background: "#1f7a7a" })
  .png({ compressionLevel: 9 })
  .toFile(path.join(listing, "grafico-destacado.png"));
console.log("docs/google-play/grafico-destacado.png");
