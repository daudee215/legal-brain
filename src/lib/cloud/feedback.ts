/** "Report a problem / suggest" (supabase/feedback.sql): a lawyer writes, the operator reads and replies on /app/admin/. */
import { supabase } from './client';

export type FeedbackKind = 'problem' | 'idea' | 'question';
export const FEEDBACK_KINDS: FeedbackKind[] = ['problem', 'idea', 'question'];
export type FeedbackStatus = 'new' | 'seen' | 'done';
export type MyFeedback = { id: number; at: string; kind: FeedbackKind; message: string; status: FeedbackStatus; reply: string; repliedAt: string | null };
export type AdminFeedback = MyFeedback & { page: string; email: string; name: string; chamber: string };

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

/** The page the person is on, without anything after "?" or "#" (which could hold search words or ids). */
export function pageOf(href: string): string {
  try {
    return new URL(href).pathname.slice(0, 300);
  } catch {
    return '';
  }
}

export async function submitFeedback(kind: FeedbackKind, message: string, page: string, chamberId: string | null): Promise<number> {
  return Number(check(await supabase().rpc('submit_feedback', { p_kind: kind, p_message: message.trim(), p_page: page, p_chamber: chamberId })));
}

/** Your last messages and any replies; [] if the feature isn't set up on the server yet. */
export async function myFeedback(): Promise<MyFeedback[]> {
  const r = await supabase().rpc('my_feedback');
  return r.error ? [] : ((r.data as MyFeedback[] | null) ?? []);
}

export async function adminFeedback(status: 'open' | 'all' | FeedbackStatus = 'open'): Promise<AdminFeedback[]> {
  return (check(await supabase().rpc('admin_feedback', { p_status: status })) as AdminFeedback[] | null) ?? [];
}

export async function adminSetFeedback(id: number, status: FeedbackStatus, reply: string): Promise<void> {
  check(await supabase().rpc('admin_set_feedback', { p_id: id, p_status: status, p_reply: reply }));
}
