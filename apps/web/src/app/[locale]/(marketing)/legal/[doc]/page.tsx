import { LEGAL_VERSIONS } from "@repo/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { APP_NAME } from "@/lib/env";
import { routes } from "@/lib/routes";

const DOCS = ["privacidad", "terminos", "cookies", "aviso-legal"] as const;
type Doc = (typeof DOCS)[number];
type LegalSection = { heading: string; paragraphs?: string[]; items?: string[] };

// Which accepted document version each page belongs to (see LEGAL_VERSIONS).
const VERSION: Record<Doc, string> = {
  privacidad: LEGAL_VERSIONS.privacy,
  cookies: LEGAL_VERSIONS.privacy,
  terminos: LEGAL_VERSIONS.terms,
  "aviso-legal": LEGAL_VERSIONS.terms,
};

const isDoc = (value: string): value is Doc => (DOCS as readonly string[]).includes(value);
const withAppName = (text: string) => text.replaceAll("{appName}", APP_NAME);

export function generateStaticParams() {
  return DOCS.map((doc) => ({ doc }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/legal/[doc]">): Promise<Metadata> {
  const { doc } = await params;
  if (!isDoc(doc)) return {};
  const t = await getTranslations("legal.docs");
  return {
    title: t(`${doc}.title`),
    description: t(`${doc}.description`),
    alternates: { canonical: routes.legal(doc) },
  };
}

export default async function LegalPage({ params }: PageProps<"/[locale]/legal/[doc]">) {
  const { doc } = await params;
  if (!isDoc(doc)) notFound();
  const t = await getTranslations("legal");
  const format = await getFormatter();
  const [year, month] = VERSION[doc].split("-").map(Number);
  const updated = format.dateTime(new Date(Date.UTC(year, month - 1, 1)), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const sections = t.raw(`docs.${doc}.sections`) as LegalSection[];

  return (
    <article className="mx-auto grid max-w-3xl gap-8 px-6 py-16">
      <header className="grid gap-3">
        <p role="note" className="rounded-md border bg-muted px-3 py-2 text-sm font-medium">
          {t("draftNotice")}
        </p>
        <h1 className="text-3xl font-bold tracking-tight">{t(`docs.${doc}.title`)}</h1>
        <p className="text-sm text-muted-foreground">{t("lastUpdated", { date: updated })}</p>
      </header>
      {sections.map((section) => (
        <section key={section.heading} className="grid gap-3">
          <h2 className="text-lg font-semibold">{section.heading}</h2>
          {section.paragraphs?.map((paragraph) => (
            <p key={paragraph} className="leading-relaxed text-pretty">
              {withAppName(paragraph)}
            </p>
          ))}
          {section.items ? (
            <ul className="grid list-disc gap-2 pl-6 leading-relaxed">
              {section.items.map((item) => (
                <li key={item}>{withAppName(item)}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
      <nav aria-labelledby="other-legal" className="grid gap-2 border-t pt-6 text-sm">
        <h2 id="other-legal" className="font-medium">
          {t("otherDocuments")}
        </h2>
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          {DOCS.filter((other) => other !== doc).map((other) => (
            <li key={other}>
              <Link href={routes.legal(other)} className="underline underline-offset-2">
                {t(`docs.${other}.title`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </article>
  );
}
