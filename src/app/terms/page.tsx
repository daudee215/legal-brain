import type { Metadata } from 'next';
import { LegalView } from '../../components/marketing/LegalView';

export const metadata: Metadata = {
  title: 'Terms of Service · Wakeel Pro',
  description: 'The agreement for using Wakeel Pro, in English and Urdu.',
};

export default function TermsPage() {
  return <LegalView kind="terms" />;
}
