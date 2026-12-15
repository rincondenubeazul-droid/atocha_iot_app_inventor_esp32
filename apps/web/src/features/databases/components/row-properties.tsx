"use client";

import { Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { EditableCell } from "@/features/databases/components/editable-cell";
import { PropertyIcon } from "@/features/databases/components/property-menu";
import {
  useDatabaseRealtime,
  useDatabaseSchema,
  useRow,
  useRowMutations,
} from "@/features/databases/hooks";

type Props = {
  databaseId: string;
  rowId: string;
  editable: boolean;
};

/** Property values of a database row, shown above its content on the row page. */
export function RowProperties({ databaseId, rowId, editable }: Props) {
  const t = useTranslations("database");
  const schema = useDatabaseSchema(databaseId);
  const row = useRow(databaseId, rowId);
  const mutations = useRowMutations(databaseId);
  useDatabaseRealtime(databaseId);

  if (schema.isError || row.isError) return null;
  if (!schema.data || !row.data) {
    return (
      <div className="flex h-12 items-center text-muted-foreground">
        <Loader2Icon aria-hidden className="size-4 animate-spin" />
        <span className="sr-only">{t("panelLabel")}</span>
      </div>
    );
  }

  const properties = schema.data.properties.filter((p) => p.type !== "title");
  if (properties.length === 0) return null;
  const data = row.data;

  return (
    <section aria-label={t("panelLabel")} className="mb-6 border-b pb-4">
      <dl className="grid grid-cols-[minmax(8rem,12rem)_1fr] gap-x-4 gap-y-1 text-sm">
        {properties.map((property) => (
          <div key={property.id} className="contents">
            <dt className="flex min-h-9 items-center gap-2 text-muted-foreground">
              <PropertyIcon type={property.type} />
              <span className="truncate">{property.name}</span>
            </dt>
            <dd className="min-w-0">
              <EditableCell
                property={property}
                row={data}
                mutations={mutations}
                editable={editable}
                className="rounded-md hover:bg-accent"
              />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
