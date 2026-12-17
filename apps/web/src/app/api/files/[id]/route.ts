import { uuidSchema } from "@repo/shared";
import { createSignedReadUrl, SIGNED_URL_TTL } from "@/features/files/storage";
import { shareTokenSchema } from "@/features/public-page/schemas";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const notFound = () =>
  new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

/** Path in Storage of a file the reader may see, or null. */
async function objectPathFor(fileId: string, shareToken: string | null): Promise<string | null> {
  if (shareToken !== null) {
    // Image of a page published on the web: the token proves access, no session needed.
    if (!shareTokenSchema.safeParse(shareToken).success) return null;
    const { data } = await createAdminClient().rpc("get_shared_file", {
      p_token: shareToken,
      p_file_id: fileId,
    });
    return data ?? null;
  }
  const supabase = await createClient();
  const { data: file } = await supabase
    .from("files")
    .select("object_path, uploaded_at")
    .eq("id", fileId)
    .maybeSingle();
  return file?.uploaded_at ? file.object_path : null;
}

/**
 * Serves an uploaded file: RLS on `public.files` decides whether the user may see
 * it (the page's access rules), or, with `?s=<token>`, the page must be inside a
 * page published on the web. Then the server redirects to a short-lived signed
 * URL. Storage itself has no client policies.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/files/[id]">) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return notFound();
  const shareToken = new URL(request.url).searchParams.get("s");

  const objectPath = await objectPathFor(id, shareToken);
  if (!objectPath) return notFound();
  const signedUrl = await createSignedReadUrl(objectPath);
  if (!signedUrl) return notFound();
  return new Response(null, {
    status: 302,
    headers: {
      Location: signedUrl,
      // Shorter than the signed URL so a cached redirect never points to an expired one.
      "Cache-Control": `private, max-age=${SIGNED_URL_TTL - 30}`,
      "Referrer-Policy": "no-referrer",
    },
  });
}
