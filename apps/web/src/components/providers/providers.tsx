"use client";

import { ThemeProvider } from "next-themes";
import { type ReactNode, Suspense } from "react";
import { FlashNotice } from "@/components/feedback/flash-notice";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Analytics } from "@/features/analytics/analytics";
import { QueryProvider } from "@/components/providers/query-provider";
import { CookieBanner } from "@/features/consent/components/cookie-banner";
import { ConsentProvider } from "@/features/consent/consent-provider";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <ConsentProvider>
        <TooltipProvider delayDuration={400}>
          <QueryProvider>{children}</QueryProvider>
          <Toaster />
          <Suspense fallback={null}>
            <FlashNotice />
          </Suspense>
          <CookieBanner />
          <Analytics />
        </TooltipProvider>
      </ConsentProvider>
    </ThemeProvider>
  );
}
