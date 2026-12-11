'use client';

import { useEffect } from 'react';
import { inPlayApp } from '../../lib/playStore';

/** Notes on the first page of a visit whether it was opened by the Play Store app, before the address loses ?src=play. */
export function PlayAppMark() {
  useEffect(() => void inPlayApp(), []);
  return null;
}
