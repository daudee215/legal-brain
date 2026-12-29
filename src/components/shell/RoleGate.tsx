'use client';

import { Lock } from 'lucide-react';
import { useLang } from '../../lib/i18n';
import { can, type Action } from '../../lib/permissions';
import { useRole } from './RoleProvider';

export function RoleGate({ action, children }: { action: Action; children: React.ReactNode }) {
  const { role } = useRole();
  const { t } = useLang();
  if (can(role, action)) return <>{children}</>;
  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-line bg-paper p-8 text-center">
      <Lock className="mx-auto mb-3 h-8 w-8 text-bronze" aria-hidden />
      <h1 className="text-xl font-semibold">{t('safety.restricted')}</h1>
      <p className="mt-2 text-ink-soft">{t('safety.restrictedBody', { role: t(`role.${role}`) })}</p>
    </div>
  );
}
