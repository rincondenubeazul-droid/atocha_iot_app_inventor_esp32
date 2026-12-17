import "server-only";
import { blocksToMarkdown, parseFileUrl, parseStoredBlocks } from "@repo/editor-schema";
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { getTranslations } from "next-intl/server";
import { FILES_BUCKET } from "@/features/files/constants";
import { routing } from "@/i18n/routing";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import {
  type ExportPage,
  planPages,
  relativeLink,
  safeName,
  toCsv,
  uniqueName,
} from "./export-plan";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Labels = Awaited<ReturnType<typeof labelsFor>>;

/** Images are copied into the archive until this many bytes; later ones stay as links. */
const MAX_FILE_BYTES = 500 * 1024 * 1024;
const PAGE_SIZE = 1000;
const CHUNK = 100;
const HIGH_WATER_MARK = 8 * 1024 * 1024;

async function labelsFor() {
  const t = await getTranslations({ locale: routing.defaultLocale, namespace: "export" });
  return {
    readme: (date: string) => t("readme", { date, app: env.NEXT_PUBLIC_APP_NAME }),
    accountFolder: t("accountFolder"),
    filesFolder: t("filesFolder"),
    sharedFolder: t("sharedFolder"),
    privateFolder: t("privateFolder"),
    untitled: t("untitled"),
    yes: t("yes"),
    no: t("no"),
  };
}

const chunks = <T>(items: T[], size = CHUNK): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * The account export as a ZIP stream: everything the user can read in each of
 * their workspaces (pages as Markdown, databases as CSV, images), plus their
 * profile, legal acceptances, comments and AI conversations. Reads with the
 * user's session, so RLS decides what goes in; only the image bytes are read
 * with the secret key, for files the user can already see.
 */
export function exportStream(supabase: Supabase, userId: string): ReadableStream<Uint8Array> {
  let cancelled = false;
  return new ReadableStream<Uint8Array>(
    {
      start(controller) {
        const zip = new Zip((error, chunk, final) => {
          if (cancelled) return;
          if (error) return controller.error(error);
          controller.enqueue(chunk);
          if (final) controller.close();
        });
        // Wait while the client is slower than us so large exports do not pile up in memory.
        const drain = async () => {
          while (!cancelled && (controller.desiredSize ?? 1) <= 0) {
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
          if (cancelled) throw new Error("export cancelled");
        };
        const writer = {
          async text(path: string, text: string) {
            const file = new ZipDeflate(path, { level: 6 });
            zip.add(file);
            file.push(strToU8(text), true);
            await drain();
          },
          async binary(path: string, bytes: Uint8Array) {
            const file = new ZipPassThrough(path);
            zip.add(file);
            file.push(bytes, true);
            await drain();
          },
        };
        writeExport(supabase, userId, writer)
          .then(() => zip.end())
          .catch((error: unknown) => {
            if (cancelled) return;
            console.error("[export] failed", error instanceof Error ? error.message : error);
            controller.error(error);
          });
      },
      cancel() {
        cancelled = true;
      },
    },
    new ByteLengthQueuingStrategy({ highWaterMark: HIGH_WATER_MARK }),
  );
}

type Writer = {
  text(path: string, text: string): Promise<void>;
  binary(path: string, bytes: Uint8Array): Promise<void>;
};

async function writeExport(supabase: Supabase, userId: string, out: Writer) {
  const labels = await labelsFor();
  const today = new Date().toISOString().slice(0, 10);
  await out.text("LEEME.txt", labels.readme(today));

  const [profile, legal, memberships, conversations, comments] = await Promise.all([
    supabase
      .from("profiles")
      .select("email, display_name, locale, created_at")
      .eq("id", userId)
      .single(),
    supabase.from("legal_acceptances").select("document, version, accepted_at").order("id"),
    supabase
      .from("workspace_members")
      .select("role, created_at, workspace:workspaces(id, name, slug, plan)")
      .eq("user_id", userId),
    supabase
      .from("ai_conversations")
      .select("id, title, created_at, workspace_id, ai_messages(role, content, created_at)")
      .eq("user_id", userId)
      .order("created_at"),
    supabase
      .from("comments")
      .select("id, page_id, body, created_at, updated_at")
      .eq("author_id", userId)
      .is("deleted_at", null)
      .order("created_at"),
  ]);
  for (const result of [profile, legal, memberships, conversations, comments]) {
    if (result.error) throw new Error(`export read: ${result.error.code}`);
  }

  const account = labels.accountFolder;
  const workspaces = (memberships.data ?? []).flatMap((m) =>
    m.workspace ? [{ ...m.workspace, role: m.role, joined_at: m.created_at }] : [],
  );
  await out.text(
    `${account}/perfil.json`,
    json({ profile: profile.data, legal_acceptances: legal.data, workspaces }),
  );
  await out.text(`${account}/conversaciones-ia.json`, json(conversations.data));
  await out.text(
    `${account}/comentarios.json`,
    json(
      (comments.data ?? []).map(({ body, ...comment }) => ({
        ...comment,
        text: blocksToMarkdown(parseStoredBlocks(body) ?? []).trim(),
      })),
    ),
  );

  const roots = new Set<string>([account.toLowerCase(), "leeme.txt"]);
  let fileBudget = MAX_FILE_BYTES;
  for (const workspace of workspaces) {
    const root = uniqueName(safeName(workspace.name, workspace.slug), roots);
    fileBudget = await writeWorkspace(supabase, out, labels, workspace.id, root, fileBudget);
  }
}

type PageRow = ExportPage & {
  icon: string | null;
  properties: Record<string, unknown>;
};

async function readPages(supabase: Supabase, workspaceId: string): Promise<PageRow[]> {
  const pages: PageRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("pages")
      .select(
        "id, parent_id, database_id, private_owner_id, kind, title, position, icon, properties",
      )
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`export pages: ${error.code}`);
    pages.push(...(data as PageRow[]));
    if (data.length < PAGE_SIZE) return pages;
  }
}

type Property = {
  id: string;
  database_id: string;
  name: string;
  type: string;
  config: { options?: { id: string; name: string }[] };
  position: string;
};

async function writeWorkspace(
  supabase: Supabase,
  out: Writer,
  labels: Labels,
  workspaceId: string,
  root: string,
  initialBudget: number,
): Promise<number> {
  let fileBudget = initialBudget;
  const pages = await readPages(supabase, workspaceId);
  const plan = planPages(pages, {
    root,
    sharedFolder: labels.sharedFolder,
    privateFolder: labels.privateFolder,
    untitled: labels.untitled,
  });
  const titles = new Map(pages.map((page) => [page.id, page.title || labels.untitled]));

  const [{ data: properties, error: propsError }, { data: files, error: filesError }] =
    await Promise.all([
      supabase
        .from("database_properties")
        .select("id, database_id, name, type, config, position")
        .eq("workspace_id", workspaceId),
      supabase
        .from("files")
        .select("id, object_path, size_bytes")
        .eq("workspace_id", workspaceId)
        .not("uploaded_at", "is", null),
    ]);
  if (propsError || filesError) throw new Error("export schema read failed");
  const propsByDatabase = new Map<string, Property[]>();
  for (const property of (properties ?? []) as Property[]) {
    const list = propsByDatabase.get(property.database_id) ?? [];
    list.push(property);
    propsByDatabase.set(property.database_id, list);
  }
  for (const list of propsByDatabase.values()) {
    list.sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
  }

  // Images keep their extension; the name is the file id so it never collides.
  const filePaths = new Map(
    (files ?? []).map((file) => {
      const extension = /\.([a-z0-9]{1,8})$/i.exec(file.object_path)?.[1]?.toLowerCase() ?? "bin";
      return [file.id, { ...file, path: `${root}/${labels.filesFolder}/${file.id}.${extension}` }];
    }),
  );
  const usedFiles = new Set<string>();

  const relations = await readRelations(
    supabase,
    pages.filter((page) => page.database_id).map((page) => page.id),
  );
  const cell = (page: PageRow, property: Property): string => {
    const value = page.properties[property.id];
    switch (property.type) {
      case "title":
        return page.title;
      case "checkbox":
        return value === true ? labels.yes : labels.no;
      case "select":
        return property.config.options?.find((option) => option.id === value)?.name ?? "";
      case "date": {
        const date = value as { start?: string; end?: string | null } | undefined;
        if (!date?.start) return "";
        return date.end ? `${date.start}/${date.end}` : date.start;
      }
      case "relation":
        return (relations.get(`${property.id}:${page.id}`) ?? [])
          .map((id) => titles.get(id) ?? "")
          .filter(Boolean)
          .join("; ");
      default:
        return value === undefined || value === null ? "" : String(value);
    }
  };

  const ordered = pages
    .filter((page) => plan.has(page.id))
    .sort((a, b) => plan.get(a.id)!.file.localeCompare(plan.get(b.id)!.file));

  for (const batch of chunks(ordered.filter((page) => page.kind === "page"))) {
    const { data: contents, error } = await supabase
      .from("page_contents")
      .select("page_id, blocks")
      .in(
        "page_id",
        batch.map((page) => page.id),
      );
    if (error) throw new Error(`export contents: ${error.code}`);
    const blocksOf = new Map((contents ?? []).map((row) => [row.page_id, row.blocks]));
    for (const page of batch) {
      const file = plan.get(page.id)!.file;
      const heading = `# ${page.icon ? `${page.icon} ` : ""}${page.title || labels.untitled}\n\n`;
      const rowProperties = page.database_id
        ? (propsByDatabase.get(page.database_id) ?? [])
            .filter((property) => property.type !== "title")
            .map((property) => `- **${property.name}**: ${cell(page, property)}`)
            .join("\n")
        : "";
      const body = blocksToMarkdown(parseStoredBlocks(blocksOf.get(page.id)) ?? [], {
        titles,
        links: {
          page: (id) => {
            const target = plan.get(id);
            return target ? relativeLink(file, target.file) : null;
          },
          href: (href) => {
            const fileId = parseFileUrl(href);
            const target = fileId ? filePaths.get(fileId) : undefined;
            // Copy the image while the budget lasts; otherwise keep the app link.
            if (target && (usedFiles.has(target.id) || target.size_bytes <= fileBudget)) {
              if (!usedFiles.has(target.id)) fileBudget -= target.size_bytes;
              usedFiles.add(target.id);
              return relativeLink(file, target.path);
            }
            return href.startsWith("/") ? new URL(href, env.NEXT_PUBLIC_SITE_URL).toString() : href;
          },
        },
      });
      await out.text(file, `${heading}${rowProperties ? `${rowProperties}\n\n` : ""}${body}`);
    }
  }

  for (const database of ordered.filter((page) => page.kind === "database")) {
    const columns = propsByDatabase.get(database.id) ?? [];
    const rows = pages
      .filter((page) => page.database_id === database.id)
      .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
    await out.text(
      plan.get(database.id)!.file,
      toCsv([
        columns.map((column) => column.name),
        ...rows.map((row) => columns.map((column) => cell(row, column))),
      ]),
    );
  }

  const bucket = createAdminClient().storage.from(FILES_BUCKET);
  for (const id of usedFiles) {
    const target = filePaths.get(id)!;
    const { data, error } = await bucket.download(target.object_path);
    if (error || !data) continue;
    await out.binary(target.path, new Uint8Array(await data.arrayBuffer()));
  }
  return fileBudget;
}

async function readRelations(supabase: Supabase, rowIds: string[]) {
  const map = new Map<string, string[]>();
  for (const batch of chunks(rowIds)) {
    const { data, error } = await supabase
      .from("page_relations")
      .select("property_id, from_page_id, to_page_id")
      .in("from_page_id", batch);
    if (error) throw new Error(`export relations: ${error.code}`);
    for (const relation of data ?? []) {
      const key = `${relation.property_id}:${relation.from_page_id}`;
      map.set(key, [...(map.get(key) ?? []), relation.to_page_id]);
    }
  }
  return map;
}
