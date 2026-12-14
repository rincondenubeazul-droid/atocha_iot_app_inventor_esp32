/**
 * Removes secrets from data sent to error monitoring. Invitation tokens travel in
 * the URL path and auth codes in the query string; request bodies may contain
 * passwords. Pure functions so they can be unit-tested.
 */

const FILTERED = "[Filtered]";
const SECRET_PATH = /(\/invitacion\/)[^/?#]+/g;
const SECRET_KEYS = ["token_hash", "token", "code", "access_token", "refresh_token"];
const SECRET_PARAM = new RegExp(`([?&#](?:${SECRET_KEYS.join("|")})=)[^&#]*`, "gi");
const SECRET_HEADERS = new Set(["cookie", "authorization", "set-cookie"]);

export function scrubUrl(url: string): string {
  return url.replace(SECRET_PATH, `$1${FILTERED}`).replace(SECRET_PARAM, `$1${FILTERED}`);
}

type Scrubbable = {
  request?: {
    url?: string;
    query_string?: unknown;
    cookies?: unknown;
    data?: unknown;
    headers?: Record<string, string>;
  };
  transaction?: string;
  breadcrumbs?: Breadcrumb[];
};

type Breadcrumb = { data?: Record<string, unknown> | undefined };

const isSecretKey = (key: string) => SECRET_KEYS.includes(key.toLowerCase());

function scrubQuery(query: unknown): unknown {
  if (typeof query === "string") return scrubUrl(`?${query}`).slice(1);
  if (Array.isArray(query)) {
    return query.map((pair) =>
      Array.isArray(pair) && typeof pair[0] === "string" && isSecretKey(pair[0])
        ? [pair[0], FILTERED]
        : pair,
    );
  }
  if (query && typeof query === "object") {
    return Object.fromEntries(
      Object.entries(query).map(([key, value]) => [key, isSecretKey(key) ? FILTERED : value]),
    );
  }
  return query;
}

export function scrubBreadcrumb<T extends Breadcrumb>(breadcrumb: T): T {
  if (!breadcrumb.data) return breadcrumb;
  const data = { ...breadcrumb.data };
  for (const key of ["url", "from", "to"]) {
    if (typeof data[key] === "string") data[key] = scrubUrl(data[key]);
  }
  return { ...breadcrumb, data };
}

export function scrubEvent<T extends Scrubbable>(event: T): T {
  const scrubbed: T = { ...event };
  if (event.request) {
    const request = { ...event.request };
    delete request.cookies;
    delete request.data;
    if (request.url) request.url = scrubUrl(request.url);
    if (request.query_string !== undefined) request.query_string = scrubQuery(request.query_string);
    if (request.headers) {
      request.headers = Object.fromEntries(
        Object.entries(request.headers).filter(([name]) => !SECRET_HEADERS.has(name.toLowerCase())),
      );
    }
    scrubbed.request = request;
  }
  if (event.transaction) scrubbed.transaction = scrubUrl(event.transaction);
  if (event.breadcrumbs) scrubbed.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
  return scrubbed;
}
