/** Public URL paths (Spanish first; see i18n/routing.ts). */
export const routes = {
  home: "/",
  signIn: "/entrar",
  signUp: "/registro",
  checkEmail: "/revisa-tu-correo",
  forgotPassword: "/recuperar-contrasena",
  resetPassword: "/restablecer-contrasena",
  onboarding: "/onboarding",
  acceptLegal: "/aceptar-condiciones",
  account: "/cuenta",
  accountExport: "/api/account/export",
  accountDeleted: "/cuenta-eliminada",
  pricing: "/precios",
  workspaces: "/w",
  workspace: (slug: string) => `/w/${slug}`,
  page: (slug: string, pageId: string) => `/w/${slug}/p/${pageId}`,
  settings: (slug: string) => `/w/${slug}/ajustes`,
  trash: (slug: string) => `/w/${slug}/papelera`,
  ai: (slug: string) => `/w/${slug}/ia`,
  invitation: (token: string) => `/invitacion/${token}`,
  /** A page opened by someone who is not a member of its workspace (a guest). */
  sharedPage: (pageId: string) => `/p/${pageId}`,
  sharedWithMe: "/compartido",
  /** Invite link (needs a session) or page published on the web (no session). */
  shareLink: (token: string) => `/s/${token}`,
  legal: (doc: "privacidad" | "terminos" | "cookies" | "aviso-legal") => `/legal/${doc}`,
} as const;

/** Paths that need a session (checked optimistically in the proxy, enforced on the server). */
export const PROTECTED_PREFIXES = [
  "/w",
  "/p",
  "/compartido",
  "/onboarding",
  "/cuenta",
  "/invitacion",
  "/aceptar-condiciones",
  "/restablecer-contrasena",
];

/** Paths only for signed-out visitors. */
export const GUEST_ONLY_PREFIXES = ["/entrar", "/registro", "/recuperar-contrasena"];

export function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}
