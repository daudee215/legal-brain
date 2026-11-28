import type { Metadata } from 'next';
import { LegalView } from '../../components/marketing/LegalView';

export const metadata: Metadata = {
  title: 'Privacy Policy · Wakeel Pro',
  description: 'What Wakeel Pro keeps about you and your practice, where, and who can see it. In English and Urdu.',
};

export default function PrivacyPage() {
  return <LegalView kind="privacy" />;
}
