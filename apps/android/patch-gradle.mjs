// Run after `bubblewrap update`: the Android Gradle Plugin of Bubblewrap 1.28.1's template
// (8.9.1) does not read the current Android 36 platform package ("Failed to find target with
// hash string 'android-36'"). Newer versions do. Usage: node apps/android/patch-gradle.mjs <dir>
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const AGP = "8.13.2";
const GRADLE = "8.13";
const dir = path.resolve(process.argv[2] ?? ".");

async function replace(file, pattern, value) {
  const target = path.join(dir, file);
  const text = await readFile(target, "utf8");
  if (!pattern.test(text)) throw new Error(`No encuentro ${pattern} en ${file}`);
  await writeFile(target, text.replace(pattern, value));
}

await replace(
  "build.gradle",
  /com\.android\.tools\.build:gradle:[\d.]+/,
  `com.android.tools.build:gradle:${AGP}`,
);
await replace(
  "gradle/wrapper/gradle-wrapper.properties",
  /gradle-[\d.]+-bin\.zip/,
  `gradle-${GRADLE}-bin.zip`,
);
console.log(`Android Gradle Plugin ${AGP} y Gradle ${GRADLE} en ${dir}`);
