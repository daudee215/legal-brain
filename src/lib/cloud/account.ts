/**
 * "Your account": see what deleting would do, then delete. Server side is supabase/admin.sql
 * (account_deletion_plan, delete_my_account). Files can only be removed through the Storage API,
 * so the files of chambers that will disappear are removed here first.
 */
import { supabase } from './client';

export type DeletionStep = { chamberId: string; chamberName: string; action: 'delete' | 'leave' | 'blocked'; others: number };

const BUCKET = 'chamber-files';

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export async function deletionPlan(): Promise<DeletionStep[]> {
  const rows = check(await supabase().rpc('account_deletion_plan')) as { chamber_id: string; chamber_name: string; action: DeletionStep['action']; others: number }[] | null;
  return (rows ?? []).map((r) => ({ chamberId: r.chamber_id, chamberName: r.chamber_name, action: r.action, others: Number(r.others) }));
}

/** Every stored path under one chamber's folder (Storage lists one level at a time). */
export async function listChamberFiles(chamberId: string): Promise<string[]> {
  const out: string[] = [];
  const queue = [chamberId];
  while (queue.length) {
    const prefix = queue.shift()!;
    for (let offset = 0; ; offset += 1000) {
      const entries = check(await supabase().storage.from(BUCKET).list(prefix, { limit: 1000, offset })) ?? [];
      for (const e of entries) {
        const path = `${prefix}/${e.name}`;
        if (e.id == null) queue.push(path);
        else out.push(path);
      }
      if (entries.length < 1000) break;
    }
  }
  return out;
}

/** Whether every step can go ahead (no chamber left without a senior). */
export function canDelete(plan: DeletionStep[]): boolean {
  return plan.every((s) => s.action !== 'blocked');
}

/** Delete the signed-in person's account. Throws with a plain message if it cannot. */
export async function deleteMyAccount(onProgress?: (msg: string) => void): Promise<void> {
  const plan = await deletionPlan();
  if (!canDelete(plan)) throw new Error('Make another member senior first, in every chamber where you are the only senior.');
  for (const s of plan.filter((p) => p.action === 'delete')) {
    onProgress?.(`Removing the files of ${s.chamberName}…`);
    const paths = await listChamberFiles(s.chamberId);
    for (let i = 0; i < paths.length; i += 100) {
      check(await supabase().storage.from(BUCKET).remove(paths.slice(i, i + 100)));
    }
  }
  onProgress?.('Deleting your account…');
  check(await supabase().rpc('delete_my_account', { p_confirm: 'DELETE' }));
}
