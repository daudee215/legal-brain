'use client';

import { useEffect } from 'react';
import { installErrorReporting } from '../../lib/errorReport';

/** Mounted once in the root layout: sends crash reports to the operator (no private contents). */
export function ErrorReporter() {
  useEffect(() => installErrorReporting(), []);
  return null;
}
