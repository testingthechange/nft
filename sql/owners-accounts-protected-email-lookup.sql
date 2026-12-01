-- Existing NFT customer registry only. Never store plaintext email/name in columns.
BEGIN;
ALTER TABLE public."Owners_Accounts"
 ADD COLUMN IF NOT EXISTS customer_email_lookup varchar(67);
CREATE UNIQUE INDEX IF NOT EXISTS owners_accounts_customer_email_lookup_unique
 ON public."Owners_Accounts" (customer_email_lookup)
 WHERE customer_email_lookup IS NOT NULL;
COMMIT;
