-- A service's icon as a Lucide name (https://lucide.dev/icons). icon keeps the
-- portal's own older name for it, where it has one, for code from before this
-- column; src/old-icons.ts reads a row that has only that.
ALTER TABLE services ADD COLUMN lucide_icon TEXT;

-- Whoever has the Manage page open from before gets a conflict and reloads,
-- instead of saving the older names as if they were Lucide's.
UPDATE services_version SET version = version + 1, write_id = NULL
  WHERE id = 1 AND EXISTS (SELECT 1 FROM services);
