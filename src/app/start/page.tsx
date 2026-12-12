import type { Metadata } from 'next';
import { StartView } from '../../components/marketing/StartView';

export const metadata: Metadata = {
  title: 'Start in 10 minutes · Wakeel Pro',
  description: 'Set up Wakeel Pro for your chamber in ten minutes: cases, hearings, cause lists, reminders and your team. In English and Urdu.',
};

export default function StartPage() {
  return <StartView />;
}
