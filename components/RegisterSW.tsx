'use client';
import { useEffect } from 'react';
import { flushOutbox } from '@/lib/outbox';

export function RegisterSW() {
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    // Resend any results that failed to send, now and whenever wifi comes back.
    flushOutbox();
    window.addEventListener('online', flushOutbox);
    return () => window.removeEventListener('online', flushOutbox);
  }, []);
  return null;
}
