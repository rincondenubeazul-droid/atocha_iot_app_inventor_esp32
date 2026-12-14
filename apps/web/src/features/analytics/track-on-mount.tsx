'use client';

import { useEffect } from 'react';
import { type AnalyticsEvent, track } from '@/features/analytics/analytics';

/** Sends one product event when mounted (no-op without analytics consent). */
export function TrackOnMount({ event }: { event: AnalyticsEvent }) {
  useEffect(() => {
    track(event);
  }, [event]);
  return null;
}
