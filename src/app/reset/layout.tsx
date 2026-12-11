import type { Metadata } from 'next';

// A sign-in step, not a page for search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
