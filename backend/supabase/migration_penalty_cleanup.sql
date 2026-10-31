-- ============================================================
-- BaadFunds migration: penalty clean-up, revert, delete, archive
-- Paste this WHOLE file into the Supabase SQL Editor and run it once.
-- Every step is safe to re-run.
-- ============================================================

-- 1. Columns the partial-withdrawal feature needs.
--    (If these were missing, the due-date sync couldn't see existing rows and
--     kept re-creating them, which is what produced the 60-70 duplicate penalties.)
alter table payments add column if not exists is_withdrawal boolean not null default false;
alter table withdrawal_requests add column if not exists amount numeric not null default 0;

-- 2. Allow a payment request to be deleted. It's kept as 'cancelled' (not erased)
--    so the auto-generator can't just create it again.
alter table payments drop constraint if exists payments_status_check;
alter table payments add constraint payments_status_check
  check (status in ('pending','attempted','approved','rejected','cancelled'));
-- If the line above complains, find the real constraint name with:
--   select conname from pg_constraint where conrelid = 'payments'::regclass and contype = 'c';
-- then drop that one by name and re-run this step.

-- 3. Lets Baad remove a closed plan from her dashboard with the ✕.
alter table investments add column if not exists archived boolean not null default false;

-- 4. One-time clean-up of the duplicates that already piled up.
--    For each plan + due date, keeps ONE row (approved beats attempted beats pending)
--    and deletes the extra unpaid copies. Approved payments are never deleted,
--    so no money is touched.
delete from payments p
using payments q
where p.investment_id = q.investment_id
  and p.due_date = q.due_date
  and p.amount > 0 and q.amount > 0
  and p.id <> q.id
  and p.status in ('pending', 'attempted', 'rejected')
  and (
    (case q.status when 'approved' then 3 when 'attempted' then 2 else 1 end)
      > (case p.status when 'approved' then 3 when 'attempted' then 2 else 1 end)
    or (
      (case q.status when 'approved' then 3 when 'attempted' then 2 else 1 end)
        = (case p.status when 'approved' then 3 when 'attempted' then 2 else 1 end)
      and (q.created_at, q.id) < (p.created_at, p.id)
    )
  );
