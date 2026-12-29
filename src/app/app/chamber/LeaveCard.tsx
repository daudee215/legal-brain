'use client';

import { Download, LogOut } from 'lucide-react';
import { useState } from 'react';
import { useCloud } from '../../../components/shell/CloudProvider';
import { btn, Card, CardTitle } from '../../../components/ui';
import { ConfirmDialog, type Confirm } from '../../../components/ui/ConfirmDialog';
import { leaveChamber } from '../../../lib/cloud/chamber';
import { friendlyError } from '../../../lib/cloud/client';
import { errorText } from '../../../components/ui/errorText';
import { downloadBlob } from '../../../lib/files';
import { useLang } from '../../../lib/i18n';
import { privateCount } from '../../../lib/privateData';
import type { Snapshot } from '../../../lib/repo';
import { privatePart } from '../../../lib/store';

/** Leave the chamber. Every member may, also one whose role cannot see the team. */
export function LeaveCard({ db }: { db: Snapshot }) {
  const { t } = useLang();
  const cloud = useCloud();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [err, setErr] = useState('');
  const { id, name, members } = db.chamber;

  const leave = () => {
    setErr('');
    if (db.me.role === 'senior' && members.length > 1 && members.filter((m) => m.role === 'senior').length === 1) {
      setErr(t('chamber.leaveOnlySenior', undefined, 'You are the only senior. Make another member senior before leaving, so someone can still manage the chamber.'));
      return;
    }
    const mine = privateCount(privatePart());
    setConfirm({
      title: t('chamber.leaveConfirmTitle', { chamber: name }, 'Leave {chamber}?'),
      body: (
        <>
          <p>{t('chamber.leaveConfirmBody', undefined, 'You will stop seeing this chamber’s cases on every device. A senior can invite you again later.')}</p>
          {mine > 0 && (
            <>
              <p className="font-medium text-ink">{t('chamber.leavePrivate', { n: mine })}</p>
              <button
                type="button"
                className={btn.ghost}
                onClick={() => downloadBlob(new Blob([JSON.stringify(privatePart())], { type: 'application/json' }), 'wakeel-pro-private.json')}
              >
                <Download className="h-4 w-4" aria-hidden /> {t('acct.left.download')}
              </button>
            </>
          )}
          {members.length === 1 && (
            <p className="text-danger">
              {t(
                'chamber.leaveLastMember',
                undefined,
                'You are the last member. Nobody will be able to open this chamber after you leave, and its data will stay on our server. To erase it, delete your account instead.',
              )}
            </p>
          )}
        </>
      ),
      confirm: t('chamber.leave', undefined, 'Leave chamber'),
      danger: true,
      run: () =>
        void (async () => {
          try {
            await leaveChamber(id);
            cloud.restart();
          } catch (x) {
            setErr(errorText(friendlyError(x), t));
          }
        })(),
    });
  };

  return (
    <Card>
      <CardTitle>{t('chamber.leave', undefined, 'Leave chamber')}</CardTitle>
      <p className="text-sm text-ink-soft">
        {t('chamber.leaveBody', { chamber: name }, 'Stop being a member of {chamber}. Your account stays; you can join or create another chamber.')}
      </p>
      <button type="button" className={`${btn.ghost} mt-3`} onClick={leave}>
        <LogOut className="h-4 w-4" aria-hidden /> {t('chamber.leave', undefined, 'Leave chamber')}
      </button>
      {err && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {err}
        </p>
      )}
      <ConfirmDialog c={confirm} onClose={() => setConfirm(null)} />
    </Card>
  );
}
