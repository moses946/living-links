-- The merchant has nowhere to register the phone number funds should be
-- released to — there's no merchant-profile table on this branch (unlike the
-- Prisma MerchantProfile on new-files), so it's captured per-link at creation
-- time, same flat-table shape the rest of living_links already uses.
alter table living_links
  add column if not exists payout_phone text;
