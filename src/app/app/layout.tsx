import type { Metadata } from 'next';
import { AppShell } from '../../components/shell/AppShell';
import { ServiceWorker } from '../../components/shell/ServiceWorker';
import { PlayAppMark } from '../../components/shell/PlayAppMark';
import { CauseListAutoSync } from '../../components/causelist/CauseListAutoSync';

/** The app is for signed-in lawyers: keep every /app/ page out of search engines (robots.txt also disallows /app/). */
export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      {children}
      <ServiceWorker />
      <PlayAppMark />
      <CauseListAutoSync />
    </AppShell>
  );
}
