/** Operator admin panel calls (supabase/admin.sql). Every function checks app_admins on the server. */
import type { Plan } from '../plans';
import { cloudEnabled, supabase } from './client';

export type AdminChamber = {
  id: string;
  name: string;
  plan: Plan;
  createdAt: string;
  seats: number;
  members: number;
  seniors: { name: string; email: string }[];
  cases: number;
  clients: number;
  hearings: number;
  dataBytes: number;
  lastSaved: string | null;
  files: number;
  fileBytes: number;
  lastSignIn: string | null;
};

export type AdminOverview = {
  generatedAt: string;
  users: number;
  usersNew7d: number;
  usersActive7d: number;
  chamberPlans: Partial<Record<Plan, number>>;
  signupsByWeek: { week: string; n: number }[];
  chambers: AdminChamber[];
  errors24h: number;
  /** Every stored file: private files, Law Books and library uploads too. This and `reminders` need supabase/stage1-2026-12.sql. */
  storedBytes?: number;
  storedFiles?: number;
  /** How the phone reminders are doing; null until their function has reported once. */
  reminders?: { lastRun: string; lastGood: string | null; note: string } | null;
};

export type AdminError = { id: number; at: string; page: string; message: string; stack: string; agent: string; release: string; signed_in: boolean };

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

/** True only for operators. Any failure (signed out, SQL not run yet) means no. */
export async function amIAdmin(): Promise<boolean> {
  if (!cloudEnabled) return false;
  try {
    const r = await supabase().rpc('is_app_admin');
    return !r.error && r.data === true;
  } catch {
    return false;
  }
}

export async function adminOverview(): Promise<AdminOverview> {
  return check(await supabase().rpc('admin_overview')) as AdminOverview;
}

export async function adminErrors(limit = 100): Promise<AdminError[]> {
  return (check(await supabase().rpc('admin_errors', { p_limit: limit })) as AdminError[] | null) ?? [];
}

export async function adminSetPlan(chamberId: string, plan: Plan): Promise<void> {
  check(await supabase().rpc('admin_set_plan', { p_chamber: chamberId, p_plan: plan }));
}

/** AI assistant usage this calendar month (Pakistan time), across everyone: counts only (supabase/ai.sql). */
export type AdminAiUsage = { month_start: string; questions: number; cached: number; credits: number; tokens_in: number; tokens_out: number; people: number };

export async function adminAiUsage(): Promise<AdminAiUsage> {
  return check(await supabase().rpc('ai_admin_usage')) as AdminAiUsage;
}

/** Give a person bonus AI credits by their sign-in email. Returns their new bonus total. */
export async function adminGrantAiCredits(email: string, credits: number): Promise<{ email: string; bonus: number }> {
  return check(await supabase().rpc('ai_admin_grant', { p_email: email, p_credits: credits })) as { email: string; bonus: number };
}
