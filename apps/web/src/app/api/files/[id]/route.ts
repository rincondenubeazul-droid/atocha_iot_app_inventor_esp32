import { uuidSchema } from "@repo/shared";
import { createSignedReadUrl, SIGNED_URL_TTL } from "@/features/files/storage";
import { createClient } from "@/lib/supabase/server";

const notFound = () =>
  new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

/**
 * Serves an uploaded file: RLS on `public.files` decides whether the user may see
 * it (the page's access rules), then the server redirects to a short-lived
 * signed URL. Storage itself has no client policies.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/files/[id]">) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) return notFound();

  const supabase = await createClient();
  const { data: file } = await supabase
    .from("files")
    .select("object_path, uploaded_at")
    .eq("id", id)
    .maybeSingle();
  if (!file?.uploaded_at) return notFound();

  const signedUrl = await createSignedReadUrl(file.object_path);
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
