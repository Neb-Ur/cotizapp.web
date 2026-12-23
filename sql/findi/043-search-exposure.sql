BEGIN;
-- Anonymous aggregates share the existing seller scope, RLS and 365-day purge.
ALTER TABLE findi.auto_branch_daily
  ADD COLUMN appearances integer NOT NULL DEFAULT 0,
  ADD COLUMN position_sum bigint NOT NULL DEFAULT 0,
  ADD COLUMN sponsored integer NOT NULL DEFAULT 0;
CREATE INDEX auto_search_exposure ON findi.auto_branch_daily(day,store_id)
  INCLUDE (appearances,sponsored) WHERE appearances>0;
COMMIT;
