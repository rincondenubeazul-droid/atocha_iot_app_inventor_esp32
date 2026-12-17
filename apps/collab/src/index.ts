import { loadEnv } from "./env";
import { errorMessage, log } from "./log";
import { createCollabServer } from "./server";
import { createSupabaseStore } from "./supabase-store";

const env = loadEnv();

const server = createCollabServer({
  store: createSupabaseStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
  port: env.PORT,
  host: env.HOST,
  allowedOrigins: env.COLLAB_ALLOWED_ORIGINS,
  debounceMs: env.COLLAB_DEBOUNCE_MS,
  maxDebounceMs: env.COLLAB_MAX_DEBOUNCE_MS,
  connectionsPerMinute: env.COLLAB_CONNECTIONS_PER_MINUTE,
});

// `listen` also stops the server on SIGINT/SIGTERM, saving pending documents first.
server
  .listen()
  .then(() => log("info", "listening", { host: env.HOST, port: env.PORT }))
  .catch((error: unknown) => {
    log("error", "listen_failed", { error: errorMessage(error) });
    process.exit(1);
  });
