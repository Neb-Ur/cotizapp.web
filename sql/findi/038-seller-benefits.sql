BEGIN;
ALTER TABLE findi.auto_parts ADD COLUMN featured_at timestamptz;
CREATE INDEX auto_parts_featured ON findi.auto_parts(store_id, featured_at DESC, id)
 WHERE featured_at IS NOT NULL AND state='publicado' AND availability='disponible' AND stock>0;
CREATE INDEX auto_events_part_activity ON findi.auto_events(resource, created_at, name)
 WHERE name IN ('view','whatsapp','call');
COMMIT;
