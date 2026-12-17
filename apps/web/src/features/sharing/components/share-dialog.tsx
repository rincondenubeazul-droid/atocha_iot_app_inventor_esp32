"use client";

import { CopyIcon, LinkIcon, Share2Icon, Trash2Icon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useCallback, useState, useTransition } from "react";
import { toast } from "sonner";
import { useMessage } from "@/components/forms/use-message";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import {
  createInviteLinkAction,
  getPageSharesAction,
  type PageShares,
  removeGuestAction,
  revokeLinkAction,
  setGuestAccessAction,
  setPublishedAction,
  shareWithEmailAction,
  type ShareLink,
} from "@/features/sharing/actions";
import { type GuestAccess, guestAccessSchema } from "@/features/sharing/schemas";

const ACCESS_LEVELS = guestAccessSchema.options;

function AccessOptions() {
  const t = useTranslations("share.access");
  return ACCESS_LEVELS.map((level) => (
    <option key={level} value={level}>
      {t(level)}
    </option>
  ));
}

function CopyField({ id, label, url }: { id: string; label: string; url: string }) {
  const t = useTranslations("share");
  return (
    <div className="flex min-w-0 flex-1 gap-2">
      <Input
        id={id}
        aria-label={label}
        value={url}
        readOnly
        onFocus={(e) => e.currentTarget.select()}
        className="min-w-0 text-xs"
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          toast.success(t("copied"));
        }}
      >
        <CopyIcon aria-hidden />
        {t("copy")}
        <span className="sr-only">{label}</span>
      </Button>
    </div>
  );
}

/**
 * "Share" dialog of a page, for users with full access: invite people by email,
 * change or remove their access, invite links and publishing on the web.
 */
export function ShareDialog({ pageId }: { pageId: string }) {
  const t = useTranslations("share");
  const message = useMessage();
  const [open, setOpen] = useState(false);
  const [shares, setShares] = useState<PageShares | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();
  const [linkAccess, setLinkAccess] = useState<GuestAccess>("view");

  const load = useCallback(() => {
    startTransition(async () => {
      const result = await getPageSharesAction({ pageId });
      if (result.ok) setShares(result.data);
      else setError(message(result.error));
    });
  }, [message, pageId]);

  const onOpenChange = (value: boolean) => {
    setOpen(value);
    setError(undefined);
    if (value) load();
  };

  /** Runs an action, shows its error, then reloads the list. */
  const run = (action: () => Promise<{ ok: boolean; error?: string }>, success?: string) => {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(message(result.error));
        return;
      }
      setError(undefined);
      if (success) toast.success(success);
      const reloaded = await getPageSharesAction({ pageId });
      if (reloaded.ok) setShares(reloaded.data);
    });
  };

  const invite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "");
    run(
      async () => {
        const result = await shareWithEmailAction({
          pageId,
          email,
          access: guestAccessSchema.parse(data.get("access")),
        });
        if (result.ok) form.reset();
        return result;
      },
      t("invited", { email }),
    );
  };

  const setPublished = (published: boolean) =>
    run(
      async () => {
        const result = await setPublishedAction({ pageId, published });
        return result;
      },
      published ? t("published") : t("unpublished"),
    );

  const links: ShareLink[] = shares?.inviteLinks ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <Share2Icon aria-hidden />
          <span className="max-sm:sr-only">{t("button")}</span>
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t("close")} className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <FormMessage>{error}</FormMessage>

        <form onSubmit={invite} className="grid gap-2" noValidate>
          <Label htmlFor="share-email">{t("emailLabel")}</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="share-email"
              name="email"
              type="email"
              autoComplete="off"
              required
              className="min-w-48 flex-1"
            />
            <NativeSelect
              name="access"
              defaultValue="view"
              aria-label={t("accessLabel")}
              className="w-40"
            >
              <AccessOptions />
            </NativeSelect>
            <Button type="submit" disabled={pending}>
              {t("invite")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("emailHint")}</p>
        </form>

        <section aria-labelledby="share-people" className="grid gap-2">
          <h3 id="share-people" className="text-sm font-medium">
            {t("people")}
          </h3>
          <p className="text-xs text-muted-foreground">{t("membersNote")}</p>
          {shares && shares.guests.length > 0 ? (
            <ul className="grid gap-2">
              {shares.guests.map((guest) => {
                const name = guest.name || guest.email;
                return (
                  <li key={guest.userId} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {guest.email}
                        {guest.viaLink ? ` · ${t("viaLink")}` : null}
                      </span>
                    </span>
                    <NativeSelect
                      value={guest.access}
                      aria-label={t("accessOf", { name })}
                      className="w-40"
                      disabled={pending}
                      onChange={(event) =>
                        run(() =>
                          setGuestAccessAction({
                            pageId,
                            userId: guest.userId,
                            access: guestAccessSchema.parse(event.target.value),
                          }),
                        )
                      }
                    >
                      <AccessOptions />
                    </NativeSelect>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => removeGuestAction({ pageId, userId: guest.userId }),
                          t("removed", { name }),
                        )
                      }
                    >
                      <XIcon aria-hidden />
                      {t("remove")}
                      <span className="sr-only">{name}</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{shares ? t("noGuests") : t("loading")}</p>
          )}
        </section>

        <section aria-labelledby="share-links" className="grid gap-2">
          <h3 id="share-links" className="text-sm font-medium">
            {t("links")}
          </h3>
          <p className="text-xs text-muted-foreground">{t("linksHint")}</p>
          {links.length > 0 ? (
            <ul className="grid gap-2">
              {links.map((link, index) => {
                const label = t("linkLabel", { access: t(`access.${link.access}`) });
                return (
                  <li key={link.id} className="flex flex-wrap items-center gap-2">
                    <CopyField id={`share-link-${index}`} label={label} url={link.url} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        run(() => revokeLinkAction({ pageId, linkId: link.id }), t("revoked"))
                      }
                    >
                      <Trash2Icon aria-hidden />
                      {t("revoke")}
                      <span className="sr-only">{label}</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <NativeSelect
              value={linkAccess}
              onChange={(event) => setLinkAccess(guestAccessSchema.parse(event.target.value))}
              aria-label={t("linkAccessLabel")}
              className="w-40"
            >
              <AccessOptions />
            </NativeSelect>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(() => createInviteLinkAction({ pageId, access: linkAccess }), t("linkCreated"))
              }
            >
              <LinkIcon aria-hidden />
              {t("createLink")}
            </Button>
          </div>
        </section>

        <section aria-labelledby="share-web" className="grid gap-2">
          <h3 id="share-web" className="text-sm font-medium">
            {t("web")}
          </h3>
          <div className="flex items-start gap-2">
            <Checkbox
              id="share-publish"
              checked={Boolean(shares?.publicLink)}
              disabled={pending || !shares}
              onCheckedChange={(checked) => setPublished(checked === true)}
              aria-describedby="share-publish-hint"
            />
            <div className="grid gap-1">
              <Label htmlFor="share-publish">{t("publish")}</Label>
              <p id="share-publish-hint" className="text-xs text-muted-foreground">
                {t("publishHint")}
              </p>
            </div>
          </div>
          {shares?.publicLink ? (
            <CopyField id="share-public" label={t("publicLink")} url={shares.publicLink.url} />
          ) : null}
        </section>
      </DialogContent>
    </Dialog>
  );
}
