BEGIN;
CREATE INDEX auto_donors_public_quota ON findi.auto_donors(store_id,id) WHERE state='publicado';
CREATE INDEX auto_parts_loose_quota ON findi.auto_parts(store_id,confirmed_at DESC,id) WHERE donor_id IS NULL AND state='publicado' AND availability='disponible' AND stock>0;
COMMIT;
