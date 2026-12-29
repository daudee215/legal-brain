import { supabase } from '../../../lib/cloud/client';

/**
 * Can the server send email at all? Null when it cannot say: offline, or a server without email_ready
 * (supabase/stage1-2026-12.sql), where the only way to find out is to ask for a test email.
 */
export async function emailReady(): Promise<boolean | null> {
  try {
    const r = await supabase().rpc('email_ready');
    return !r.error && typeof r.data === 'boolean' ? r.data : null;
  } catch {
    return null;
  }
}
