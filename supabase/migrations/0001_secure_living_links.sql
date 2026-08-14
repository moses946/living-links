-- Secure and extend living_links for a real escrow state machine, 2FA (code+phone)
-- delivery confirmation, and multi-rail payment collection.
--
-- Context: the previous RLS policies granted anon AND authenticated roles full
-- read/insert/update access to every row ("USING (true)" on all three), with no
-- user_id column at all. That meant any client holding the public anon key could
-- read every merchant's links and flip any link's status straight to 'Released'
-- from the browser console, bypassing any server logic entirely. This migration
-- closes that: all app access to this table now goes through server API routes
-- using the Supabase service-role key (which bypasses RLS), never the anon key.

alter table living_links
  add column if not exists user_id uuid references auth.users(id),
  add column if not exists buyer_phone text,
  add column if not exists state text not null default 'PENDING_PAYMENT',
  add column if not exists collection_channel text,
  add column if not exists collection_txn_ref text,
  add column if not exists release_txn_ref text,
  add column if not exists delivery_code text,
  add column if not exists delivery_code_used boolean not null default false,
  add column if not exists held_at timestamptz,
  add column if not exists released_at timestamptz;

alter table living_links
  add constraint living_links_state_check
  check (state in ('PENDING_PAYMENT', 'HELD', 'RELEASED', 'FAILED'));

alter table living_links
  add constraint living_links_collection_channel_check
  check (collection_channel is null or collection_channel in ('LOOP', 'MPESA'));

-- Backfill state from the old free-text status column for existing rows.
update living_links set state = case
  when status = 'Held' then 'HELD'
  when status in ('Released', 'Paid') then 'RELEASED'
  when status = 'Failed' then 'FAILED'
  else 'PENDING_PAYMENT'
end
where state = 'PENDING_PAYMENT';

drop policy if exists public_insert_living_links on living_links;
drop policy if exists public_read_living_links on living_links;
drop policy if exists public_update_living_links on living_links;

-- Merchants can only see and create their own links, via an authenticated
-- Supabase session (dashboard). Buyer-facing pages (/pay/[token], /confirm/[token])
-- and the Loop webhook go through server API routes using the service-role key,
-- which bypasses RLS entirely, so no anon policy is defined here at all.
create policy merchant_select_own_links on living_links
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy merchant_insert_own_links on living_links
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- No update policy for anon/authenticated: every state transition (HELD,
-- RELEASED, FAILED, delivery_code_used) is written server-side with the
-- service-role key, never directly by a client.
