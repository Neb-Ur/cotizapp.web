BEGIN;
ALTER TABLE findi.auto_quotes ADD COLUMN request_hash text;
ALTER TABLE findi.auto_outbox ADD COLUMN first_attempt_at timestamptz;
CREATE INDEX auto_media_owner_created ON findi.auto_media(owner_id,created_at);
COMMIT;
