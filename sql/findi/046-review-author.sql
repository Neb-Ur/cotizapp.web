BEGIN;
-- Preserve prior reviews without publishing account names retroactively.
ALTER TABLE findi.customer_reviews
  ADD COLUMN author_name text CHECK (length(btrim(author_name)) BETWEEN 2 AND 60),
  ALTER COLUMN photo DROP NOT NULL;
COMMIT;
