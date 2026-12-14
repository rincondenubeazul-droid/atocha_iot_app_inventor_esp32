'use client';

import type { PostHog } from 'posthog-js';
import { useEffect, useRef } from 'react';
import { useConsent } from '@/features/consent/consent-provider';
import { env } from '@/lib/env';

let instance: PostHog | null = null;

/** Product events (never include user content in properties). */
export type AnalyticsEvent =
  | 'signup_completed'
  | 'workspace_created'
  | 'page_created'
  | 'member_invited';

export function track(event: AnalyticsEvent, properties?: Record<string, string | number | boolean>) {
  instance?.capture(event, properties);
}

/**
 * Loads PostHog (EU) only after the visitor accepts analytics cookies; nothing is
 * downloaded or stored before. Revoking consent stops capturing and clears its data.
 */
export function Analytics() {
  const { consent } = useConsent();
  const loading = useRef(false);

  useEffect(() => {
    const key = env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!key || consent === undefined) return;

    if (consent?.analytics) {
      if (instance) {
        instance.opt_in_capturing();
        return;
      }
      if (loading.current) return;
      loading.current = true;
      void import('posthog-js').then(({ default: posthog }) => {
        posthog.init(key, {
          api_host: env.NEXT_PUBLIC_POSTHOG_HOST,
          defaults: '2025-05-24',
          person_profiles: 'identified_only',
          capture_pageview: 'history_change',
          autocapture: false,
          disable_session_recording: true,
          mask_all_text: true,
          mask_all_element_attributes: true,
        });
        instance = posthog;
      });
    } else if (instance) {
      instance.opt_out_capturing();
      instance.reset();
    }
  }, [consent]);

  return null;
}
