/**
 * Is this page running inside the Play Store app (android/, a Trusted Web Activity)?
 *
 * Google Play does not let an app it distributes take payment for subscriptions any other way than Play Billing,
 * so inside the Play app the payment screens are hidden; a plan paid on the website still works there.
 *
 * The app opens /app/?src=play, and Android sets the referrer to android-app://<package>. Either marks this tab
 * for the rest of the session. sessionStorage (not localStorage), because the Play app shares storage with Chrome
 * on the same phone and Chrome should still show payments.
 */
import { useEffect, useState } from 'react';

export const PLAY_PACKAGE = 'com.wakeelpropk.app';
const KEY = 'lb.play';

export function inPlayApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.sessionStorage.getItem(KEY) === '1') return true;
    const fromPlay =
      document.referrer.startsWith(`android-app://${PLAY_PACKAGE}`) || new URLSearchParams(window.location.search).get('src') === 'play';
    if (fromPlay) window.sessionStorage.setItem(KEY, '1');
    return fromPlay;
  } catch {
    return false;
  }
}

/** Same, for components: false on the first render (static pages), then the real answer. */
export function useInPlayApp(): boolean {
  const [play, setPlay] = useState(false);
  useEffect(() => setPlay(inPlayApp()), []);
  return play;
}
