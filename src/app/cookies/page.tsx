import type { Metadata } from 'next';
import { LegalView } from '../../components/marketing/LegalView';

export const metadata: Metadata = {
  title: 'Cookie Policy · Wakeel Pro',
  description: 'What Wakeel Pro stores in your browser, and why. No tracking.',
};

export default function CookiesPage() {
  return <LegalView kind="cookies" />;
}
