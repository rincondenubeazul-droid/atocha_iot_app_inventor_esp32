import { serverEnv } from "@/lib/env.server";

/**
 * Digital Asset Links, served at `/.well-known/assetlinks.json` (rewrite in next.config.ts).
 * It proves to Android that the app may open this site full screen, without the browser bar.
 * Not configured → 404, and the app shows Chrome's address bar.
 */
export function GET() {
  const packageName = serverEnv.ANDROID_PACKAGE_NAME;
  const fingerprints = serverEnv.ANDROID_SHA256_CERT_FINGERPRINTS;
  if (!packageName || fingerprints.length === 0) {
    return new Response("Not found", { status: 404 });
  }
  return Response.json([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ]);
}
