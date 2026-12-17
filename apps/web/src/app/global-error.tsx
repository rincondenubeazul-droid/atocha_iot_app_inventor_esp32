"use client";

import { captureClientException } from "@/lib/observability/sentry-client";
import { useEffect } from "react";

// Last-resort boundary (the root layout itself failed): no i18n available here.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    captureClientException(error);
  }, [error]);
  return (
    <html lang="es">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "2rem", textAlign: "center" }}>
        <h1>Algo ha ido mal</h1>
        <p>Recarga la página para volver a intentarlo.</p>
      </body>
    </html>
  );
}
