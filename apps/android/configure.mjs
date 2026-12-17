// Writes twa-manifest.json, the configuration Bubblewrap turns into the Android project.
// Usage (CI does this in .github/workflows/android.yml):
//   ANDROID_HOST=notasorbi.com APP_VERSION_NAME=1.0.0 APP_VERSION_CODE=1 \
//   node apps/android/configure.mjs build/android
// Optional: ANDROID_PACKAGE_ID (default com.notasorbi.app — it can never change once published),
// APP_NAME, KEYSTORE_PATH, KEY_ALIAS and ASSETS_BASE_URL (only to test against a local server).
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const env = process.env;
const outDir = path.resolve(process.argv[2] ?? "build/android");

function required(name) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Falta la variable ${name}`);
  return value;
}

const host = required("ANDROID_HOST")
  .replace(/^https?:\/\//, "")
  .replace(/\/.*$/, "");
if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) throw new Error(`Dominio no válido: ${host}`);
const packageId = env.ANDROID_PACKAGE_ID?.trim() || "com.notasorbi.app";
if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(packageId)) {
  throw new Error(`Identificador de paquete no válido: ${packageId}`);
}
const versionName = required("APP_VERSION_NAME");
const versionCode = Number.parseInt(required("APP_VERSION_CODE"), 10);
if (!Number.isInteger(versionCode) || versionCode < 1)
  throw new Error("APP_VERSION_CODE no válido");
const name = env.APP_NAME?.trim() || "Notas Orbi";
const assets = (env.ASSETS_BASE_URL?.trim() || `https://${host}`).replace(/\/$/, "");

// Colors match apps/web: background and dark theme (globals.css), brand teal for icons.
const light = "#fcfcfa";
const dark = "#1f1e1c";

const manifest = {
  packageId,
  host,
  name,
  launcherName: name,
  display: "standalone",
  orientation: "default",
  themeColor: light,
  themeColorDark: dark,
  navigationColor: light,
  navigationColorDark: dark,
  navigationDividerColor: light,
  navigationDividerColorDark: dark,
  backgroundColor: light,
  enableNotifications: false,
  enableSiteSettingsShortcut: false,
  // `app=android` lets the web hide what the app may not offer (see apps/web/src/features/pwa).
  startUrl: "/w?app=android",
  iconUrl: `${assets}/icons/icon-512.png`,
  maskableIconUrl: `${assets}/icons/maskable-512.png`,
  webManifestUrl: `${assets}/manifest.webmanifest`,
  splashScreenFadeOutDuration: 300,
  signingKey: {
    path: path.resolve(env.KEYSTORE_PATH?.trim() || "upload-key.jks"),
    alias: env.KEY_ALIAS?.trim() || "upload",
  },
  appVersion: versionName,
  appVersionCode: versionCode,
  shortcuts: [],
  generatorApp: "bubblewrap-cli",
  fallbackType: "customtabs",
  features: {},
  alphaDependencies: { enabled: false },
  isChromeOSOnly: false,
  isMetaQuest: false,
  minSdkVersion: 24,
  fingerprints: [],
  additionalTrustedOrigins: [],
  retainedBundles: [],
};

await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, "twa-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`twa-manifest.json → ${outDir} (${packageId}, ${host}, ${versionName}/${versionCode})`);
