import { redirect } from "next/navigation";
import { Suspense } from "react";
import { FullPageSpinner } from "@/components/feedback/full-page-spinner";
import { getSharedWithMe } from "@/features/sharing/queries";
import { getMyWorkspaces } from "@/features/workspaces/queries";
import { requireAppUser } from "@/lib/auth";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";

// /w sends the user to their first workspace; without one, to the pages shared with
// them (guests) or to onboarding.
export default function WorkspacesIndexPage({ searchParams }: PageProps<"/[locale]/w">) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <RedirectToWorkspace searchParams={searchParams} />
    </Suspense>
  );
}

async function RedirectToWorkspace({
  searchParams,
}: Pick<PageProps<"/[locale]/w">, "searchParams">): Promise<null> {
  await requireAppUser(routes.workspaces);
  const [workspaces, params] = await Promise.all([getMyWorkspaces(), searchParams]);
  const notice = firstParam(params, "aviso");
  const query = notice ? `?aviso=${encodeURIComponent(notice)}` : "";
  const first = workspaces[0];
  if (first) redirect(`${routes.workspace(first.slug)}${query}`);
  const shared = await getSharedWithMe();
  redirect(`${shared.length > 0 ? routes.sharedWithMe : routes.onboarding}${query}`);
}
