-- Wakeel Pro: security review fixes, December 2026 (docs/security-review-2026-12.md). Safe to re-run.
--
-- 1. Chambers: a senior could change any column of their own chamber through the API, including paid_until
--    (giving themselves a paid plan without paying), created_by and id. Seniors may only rename the chamber
--    and pick its plan (the seat check in check_plan_change still applies). paid_until is set only by
--    admin_decide_payment / admin_set_plan, which run as the database owner.
revoke update on public.chambers from authenticated;
grant update (name, plan) on public.chambers to authenticated;

-- 2. Members: a senior could rewrite any column of a member row, including user_id and chamber_id. They only
--    need to change a member's role (and name). Joining and leaving go through accept_invite and delete.
revoke update on public.members from authenticated;
grant update (role, name) on public.members to authenticated;

-- 3. Invites: seniors create and delete invites; marking one used is accept_invite's job (it runs as the owner).
revoke update on public.invites from authenticated;
grant update (note, expires_at) on public.invites to authenticated;
