import type { Metadata } from 'next';
import { LegalView } from '../../components/marketing/LegalView';

export const metadata: Metadata = {
  title: 'Refund Policy · Wakeel Pro',
  description: 'How refunds work for Wakeel Pro plans and AI credits.',
};

export default function RefundsPage() {
  return <LegalView kind="refunds" />;
}
