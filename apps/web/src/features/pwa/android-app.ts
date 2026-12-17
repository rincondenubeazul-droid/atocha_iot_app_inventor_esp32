/**
 * Detects the Android app (a Trusted Web Activity). The app opens the site with
 * `?app=android` and Chrome sets `document.referrer` to `android-app://<package>/` on the
 * first page; both survive only that first load, so the result is kept in
 * `sessionStorage`, which belongs to the app's own tab (cookies are shared with Chrome).
 */
export const ANDROID_APP_PARAM = "app";
export const ANDROID_APP_VALUE = "android";
const STORAGE_KEY = "orbi.android-app";

/**
 * Runs in `<head>` before anything else: the first page of the app may redirect on the
 * client (e.g. `/w` → `/w/<slug>`) before React mounts, losing the parameter.
 */
export const ANDROID_APP_SCRIPT = `try{if(new URLSearchParams(location.search).get(${JSON.stringify(
  ANDROID_APP_PARAM,
)})===${JSON.stringify(ANDROID_APP_VALUE)}||document.referrer.indexOf("android-app://")===0)sessionStorage.setItem(${JSON.stringify(
  STORAGE_KEY,
)},"1")}catch(e){}`;

export function detectAndroidApp(
  location: { search: string },
  referrer: string,
  storage: Pick<Storage, "getItem" | "setItem"> | null,
): boolean {
  let stored = false;
  try {
    stored = storage?.getItem(STORAGE_KEY) === "1";
  } catch {
    // Storage can be blocked; detection then only works on the first page.
  }
  if (stored) return true;
  const launched =
    new URLSearchParams(location.search).get(ANDROID_APP_PARAM) === ANDROID_APP_VALUE ||
    referrer.startsWith("android-app://");
  if (launched) {
    try {
      storage?.setItem(STORAGE_KEY, "1");
    } catch {
      // Same as above.
    }
  }
  return launched;
}

let cached: boolean | undefined;

/** In the browser: whether this tab is the Android app. Computed once per page load. */
export function isAndroidApp(): boolean {
  if (cached === undefined) {
    let storage: Storage | null = null;
    try {
      storage = window.sessionStorage;
    } catch {
      storage = null;
    }
    cached = detectAndroidApp(window.location, document.referrer, storage);
  }
  return cached;
}
