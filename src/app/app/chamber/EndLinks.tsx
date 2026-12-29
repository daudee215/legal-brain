'use client';

import { useState } from 'react';
import { ConfirmDialog, type Confirm } from '../../../components/ui/ConfirmDialog';
import { friendlyError } from '../../../lib/cloud/client';
import { errorText } from '../../../components/ui/errorText';
import { memberStatusLinks } from '../../../lib/cloud/statusLinks';
import { useLang } from '../../../lib/i18n';
import type { Member } from '../../../types';

/**
 * Client status links keep working when the person who made them leaves or may no longer edit cases. `offer` tells the
 * senior how many there are and lets them end those too: never by itself, because clients were given these links.
 * Says nothing on a server that cannot count them yet.
 */
export function useEndLinks(onDone: (text: string) => void, onError: (text: string) => void) {
  const { t } = useLang();
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const offer = async (chamberId: string | null, people: Member[]) => {
    if (!chamberId) return;
    const counted = await Promise.all(people.map(async (m) => ({ m, n: await memberStatusLinks(chamberId, m.id) })));
    const made = counted.filter((x) => x.n > 0);
    if (!made.length) return;
    setConfirm({
      title: t('chamber.links.title'),
      body: (
        <>
          {made.map(({ m, n }) => (
            <p key={m.id} className="font-medium text-ink">
              {t('chamber.links.made', { n, name: m.name || m.email })}
            </p>
          ))}
          <p>{t('chamber.links.body')}</p>
        </>
      ),
      confirm: t('chamber.links.end'),
      danger: true,
      run: () =>
        void Promise.all(made.map(({ m }) => memberStatusLinks(chamberId, m.id, true))).then(
          () => onDone(t('chamber.links.ended')),
          (e) => onError(errorText(friendlyError(e), t)),
        ),
    });
  };

  return { offer, node: <ConfirmDialog c={confirm} onClose={() => setConfirm(null)} /> };
}
