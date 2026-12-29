'use client';

import { Copy, Link2, MessageCircle, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge, btn, Card, CardTitle, DataTable, inputCls, PageHeader } from '../../../components/ui';
import { ConfirmDialog, type Confirm } from '../../../components/ui/ConfirmDialog';
import { useToast } from '../../../components/ui/Toast';
import { setMemberAccess, settingsOf } from '../../../lib/chamberSettings';
import { createInvite, inviteLink, listInvites, removeMember, revokeInvite, setMemberRole, type Invite } from '../../../lib/cloud/chamber';
import { friendlyError } from '../../../lib/cloud/client';
import { errorText } from '../../../components/ui/errorText';
import { flushSync, hasUnsyncedChanges, refreshSync } from '../../../lib/cloud/sync';
import { formatDate } from '../../../lib/dates';
import { useLang } from '../../../lib/i18n';
import { accessOf, ROLE_LABEL } from '../../../lib/permissions';
import type { Snapshot } from '../../../lib/repo';
import { PLANS, planOf } from '../../../lib/plans';
import type { Member, Role } from '../../../types';
import { useEndLinks } from './EndLinks';
import { LeaveCard } from './LeaveCard';
import { PayCard } from './PayCard';
import { ReferCard } from './ReferCard';
import { PlanCard } from './PlanCard';

const ROLES: Role[] = ['senior', 'junior', 'clerk'];
const tone = (r: Role) => (r === 'senior' ? 'ink' : r === 'junior' ? 'bronze' : 'neutral') as 'ink' | 'bronze' | 'neutral';

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Chamber page when signed in to a shared chamber: real members and invite links. */
export function CloudChamber({ db, matrix }: { db: Snapshot; matrix: React.ReactNode }) {
  const { t } = useLang();
  const roleName = (r: Role) => t(`role.${r}`, undefined, ROLE_LABEL[r]);
  const shareText = (chamber: string, role: Role, link: string) =>
    t('chamber.shareText', { chamber, role: roleName(role), link }, "You're invited to join {chamber} on Wakeel Pro as {role}. Open this link to join: {link}");
  const toast = useToast();
  const me = db.me;
  const senior = me.role === 'senior';
  const chamberId = db.chamber.id;
  const members = db.chamber.members;
  const ownRights = settingsOf(db)?.memberAccess;
  const plan = planOf(db.chamber);
  const full = members.length >= PLANS[plan].seats;
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [err, setErr] = useState('');
  const links = useEndLinks(toast.show, setErr);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [newRole, setNewRole] = useState<Role>('junior');
  const [note, setNote] = useState('');
  const [made, setMade] = useState<Invite | null>(null);
  const [busy, setBusy] = useState(false);

  const loadInvites = useCallback(async () => {
    if (!senior) return;
    try {
      setInvites(await listInvites(chamberId));
    } catch (x) {
      setErr(errorText(friendlyError(x), t));
    }
  }, [chamberId, senior, t]);
  useEffect(() => {
    void loadInvites();
    void refreshSync(); // pick up members who joined since the app opened
  }, [loadInvites]);

  /** What `fn` returns, if it is words, is shown instead of `done`. */
  const act = async (fn: () => Promise<unknown>, done: string) => {
    setErr('');
    try {
      const said = await fn();
      await refreshSync();
      toast.show(typeof said === 'string' ? said : done);
    } catch (x) {
      setErr(errorText(friendlyError(x), t));
    }
  };

  /**
   * Rights given to one person come before their role, on the server too, and stay on their name after they leave.
   * So a new role, or removing them, ends those rights.
   */
  const endOwnRights = async (m: Member) => {
    setMemberAccess(m.id, null);
    await flushSync();
  };

  const changeRole = async (m: Member, role: Role) => {
    const access = settingsOf(db)?.access;
    const stops = accessOf(m.role, access, ownRights?.[m.id]).has('cases.edit') && !accessOf(role, access).has('cases.edit');
    await setMemberRole(chamberId, m.id, role);
    if (stops) void links.offer(chamberId, [m]);
    if (!ownRights?.[m.id]) return;
    await endOwnRights(m);
    // Not done until that is saved online: until then the server still lets them do what they could before.
    if (hasUnsyncedChanges()) {
      await refreshSync().catch(() => {});
      throw new Error(t('chamber.ownNotEnded', { name: m.name }));
    }
    return t('chamber.nowRoleOwn', { name: m.name, role: roleName(role) });
  };

  const remove = async (m: Member) => {
    await removeMember(chamberId, m.id);
    void links.offer(chamberId, [m]);
    if (ownRights?.[m.id]) await endOwnRights(m);
  };

  const makeInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const inv = await createInvite(chamberId, newRole, note.trim());
      setMade(inv);
      setNote('');
      await loadInvites();
    } catch (x) {
      setErr(errorText(friendlyError(x), t));
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async (code: string) => toast.show((await copy(inviteLink(code))) ? t('chamber.linkCopied', undefined, 'Invite link copied') : t('chamber.linkSelectCopy', undefined, 'Select the link and copy it'));

  if (plan === 'solo') {
    return (
      <>
        <PageHeader
          title={db.chamber.name}
          subtitle={t('plan.soloSubtitle', undefined, 'Your solo practice — every case, date and file is yours alone. Move to Chamber when you take on juniors or a clerk.')}
        />
        <div className="max-w-xl">
          <PlanCard chamberId={chamberId} plan={plan} members={members.length} senior={senior} />
          <PayCard chamberId={chamberId} plan={plan} members={members.length} senior={senior} />
          <ReferCard chamberId={chamberId} senior={senior} />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={db.chamber.name}
        subtitle={
          plan === 'firm'
            ? t('chamber.subtitleFirm', undefined, 'Your firm — partners and staff share cases, dates and documents. Fees are visible to seniors only.')
            : t('chamber.subtitleCloud', undefined, 'Your chamber — members share cases, dates and documents. Fees are visible to seniors only.')
        }
      />
      {err && (
        <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {err}
        </p>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0 space-y-6">
          <DataTable<Member>
            rows={members}
            rowKey={(m) => m.id}
            columns={[
              {
                header: t('chamber.col.member', undefined, 'Member'),
                cell: (m) => (
                  <span className="font-medium">
                    {m.name}
                    {m.id === me.id && <span className="ms-1 text-xs font-normal text-ink-soft">{t('chamber.you', undefined, '(you)')}</span>}
                  </span>
                ),
              },
              { header: t('chamber.col.email', undefined, 'Email'), cell: (m) => <span className="text-ink-soft">{m.email}</span> },
              {
                header: t('chamber.col.role', undefined, 'Role'),
                cell: (m) =>
                  senior && m.id !== me.id ? (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <select
                        className="rounded-lg border border-line bg-paper px-2 py-1 text-sm"
                        aria-label={t('chamber.roleOf', { name: m.name }, 'Role of {name}')}
                        value={m.role}
                        onChange={(e) =>
                          void act(
                            () => changeRole(m, e.target.value as Role),
                            t('chamber.nowRole', { name: m.name, role: roleName(e.target.value as Role) }, '{name} is now {role}'),
                          )
                        }
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {roleName(r)}
                          </option>
                        ))}
                      </select>
                      {ownRights?.[m.id] && m.role !== 'senior' && <Badge tone="bronze">{t('studio.people.own', undefined, 'Own rights')}</Badge>}
                    </span>
                  ) : (
                    <Badge tone={tone(m.role)}>{roleName(m.role)}</Badge>
                  ),
              },
              {
                header: '',
                cell: (m) =>
                  senior && m.id !== me.id ? (
                    <button
                      type="button"
                      className="rounded p-1.5 text-ink-soft hover:bg-danger/10 hover:text-danger"
                      aria-label={t('chamber.removeAria', { name: m.name }, 'Remove {name}')}
                      title={t('chamber.removeTitle', undefined, 'Remove from chamber')}
                      onClick={() =>
                        setConfirm({
                          title: t('chamber.removeConfirmTitle', { name: m.name }, 'Remove {name}?'),
                          body: (
                            <>
                              <p>{t('chamber.removeBody', { name: m.name }, '{name} will immediately lose access to this chamber’s cases on every device.')}</p>
                              <p>{t('chamber.removePrivate', { name: m.name })}</p>
                            </>
                          ),
                          confirm: t('chamber.removeConfirm', undefined, 'Remove member'),
                          danger: true,
                          run: () => void act(() => remove(m), t('chamber.removed', { name: m.name }, '{name} removed')),
                        })
                      }
                    >
                      <UserMinus className="h-4 w-4" />
                    </button>
                  ) : null,
              },
            ]}
          />
          {matrix}
        </div>

        <div className="space-y-6 self-start">
          <PlanCard chamberId={chamberId} plan={plan} members={members.length} senior={senior} />
          <PayCard chamberId={chamberId} plan={plan} members={members.length} senior={senior} />
          <ReferCard chamberId={chamberId} senior={senior} />
          {senior && full ? (
            <Card>
              <p className="text-sm text-ink-soft">
                {t('plan.fullInvite', { n: PLANS[plan].seats }, 'All {n} places on your plan are taken. Remove a member or move to a bigger plan to invite someone new.')}
              </p>
            </Card>
          ) : senior ? (
            <Card>
              <CardTitle>
                <span className="inline-flex items-center gap-2">
                  <UserPlus className="h-5 w-5 text-bronze" /> {t('chamber.invite.title', undefined, 'Invite a member')}
                </span>
              </CardTitle>
              <form className="space-y-3" onSubmit={makeInvite}>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">{t('chamber.field.role', undefined, 'Role')}</span>
                  <select className={inputCls} value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
                    <option value="junior">{t('chamber.roleJunior', undefined, 'Junior')}</option>
                    <option value="clerk">{t('chamber.roleClerk', undefined, 'Clerk')}</option>
                    <option value="senior">{t('chamber.roleSeniorCo', undefined, 'Senior (co-owner)')}</option>
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">{t('chamber.note', undefined, 'Note (optional)')}</span>
                  <input
                    className={inputCls}
                    placeholder={t('chamber.notePlaceholder', undefined, 'e.g. for Bilal')}
                    maxLength={80}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <button type="submit" disabled={busy} className={`${btn.primary} w-full`}>
                  <Link2 className="h-4 w-4" aria-hidden /> {busy ? t('chamber.creating', undefined, 'Creating…') : t('chamber.createLink', undefined, 'Create invite link')}
                </button>
              </form>
              {made && (
                <div className="mt-4 space-y-2 rounded-xl border border-bronze/30 bg-bronze/10 p-3">
                  <p className="text-xs font-medium">
                    {t('chamber.sendThisLink', { role: roleName(made.role).toLowerCase() }, 'Send this link to your {role} (works once, for 14 days):')}
                  </p>
                  <input
                    readOnly
                    aria-label={t('chamber.inviteLinkAria', undefined, 'Invite link')}
                    className={`${inputCls} font-mono text-xs`}
                    value={inviteLink(made.code)}
                    onFocus={(e) => e.currentTarget.select()}
                    dir="ltr"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btn.ghost} onClick={() => void copyLink(made.code)}>
                      <Copy className="h-4 w-4" aria-hidden /> {t('chamber.copy', undefined, 'Copy')}
                    </button>
                    <a
                      className={btn.bronze}
                      href={`https://wa.me/?text=${encodeURIComponent(shareText(db.chamber.name, made.role, inviteLink(made.code)))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
                    </a>
                  </div>
                </div>
              )}
              {invites.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-sm font-semibold">{t('chamber.pending', undefined, 'Pending invites')}</h3>
                  <ul className="divide-y divide-line text-sm">
                    {invites.map((i) => (
                      <li key={i.code} className="flex items-center gap-2 py-2">
                        <Badge tone={tone(i.role)}>{roleName(i.role)}</Badge>
                        <span className="min-w-0 flex-1 truncate text-ink-soft">
                          {i.note || t('chamber.noNote', undefined, 'No note')} · {t('chamber.until', { date: formatDate(i.expires_at) }, 'until {date}')}
                        </span>
                        <button
                          type="button"
                          className="rounded p-1.5 text-ink-soft hover:bg-line"
                          aria-label={t('chamber.copyInviteAria', undefined, 'Copy invite link')}
                          onClick={() => void copyLink(i.code)}
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          className="rounded p-1.5 text-ink-soft hover:bg-danger/10 hover:text-danger"
                          aria-label={t('chamber.revokeAria', undefined, 'Revoke invite')}
                          onClick={() =>
                            void act(async () => {
                              await revokeInvite(i.code);
                              if (made?.code === i.code) setMade(null);
                              await loadInvites();
                            }, t('chamber.revoked', undefined, 'Invite revoked'))
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          ) : (
            <Card>
              <p className="text-sm text-ink-soft">{t('chamber.onlySenior', undefined, 'Only a senior advocate can invite or remove members.')}</p>
            </Card>
          )}
          <LeaveCard db={db} />
        </div>
      </div>
      <ConfirmDialog c={confirm} onClose={() => setConfirm(null)} />
      {links.node}
      {toast.node}
    </>
  );
}
