'use client';

import { useEffect, useState } from 'react';
import { todayKey } from './dates';

/**
 * Today in Pakistan ('YYYY-MM-DD'), kept right on a page that is left open overnight: checked when the app comes back
 * to the screen and once a minute. Not for text in a page's first render, which is built before the visit.
 */
export function useToday(): string {
  const [day, setDay] = useState(() => todayKey());
  useEffect(() => {
    const check = () => setDay(todayKey());
    const id = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);
  return day;
}
