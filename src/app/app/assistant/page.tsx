'use client';

import { useMemo } from 'react';
import { AssistantPanel } from '../../../components/assistant/AssistantPanel';
import { useCloud } from '../../../components/shell/CloudProvider';
import { RoleGate } from '../../../components/shell/RoleGate';
import { PageHeader } from '../../../components/ui';
import { practiceNames } from '../../../lib/assistant';
import { cloudAssistant } from '../../../lib/cloud/assistant';
import { useLang } from '../../../lib/i18n';
import { snapshot } from '../../../lib/repo';
import { useData } from '../../../lib/useData';

/** AI legal research with per-person credits. Needs a signed-in account; chats stay on this device. */
export default function AssistantPage() {
  const { t } = useLang();
  const { view, email } = useCloud();
  const snap = useData(() => snapshot(), []);
  const names = useMemo(() => (snap ? practiceNames(snap) : []), [snap]);
  const signedIn = view === 'loading' ? 'loading' : view === 'off' || view === 'mfa' ? 'no' : 'yes';
  return (
    <RoleGate action="assistant">
      <PageHeader title={t('assistant.title')} subtitle={t('assistant.subtitle')} />
      <AssistantPanel backend={cloudAssistant} signedIn={signedIn} email={email} names={names} />
    </RoleGate>
  );
}
