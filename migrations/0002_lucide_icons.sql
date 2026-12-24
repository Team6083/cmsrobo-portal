-- A service's icon is now a Lucide name (https://lucide.dev/icons), not one of
-- the portal's own. Renames those whose Lucide name differs, so every service
-- keeps its picture; archive, clock, link, mail, printer and tag stay.
UPDATE services SET icon = CASE icon
  WHEN 'book' THEN 'book-open'
  WHEN 'chart' THEN 'chart-line'
  WHEN 'folder' THEN 'folder-git-2'
  WHEN 'key' THEN 'key-round'
  WHEN 'message' THEN 'messages-square'
  WHEN 'scan' THEN 'scan-barcode'
  ELSE icon
END;

-- Whoever has the Manage page open with the old names gets a conflict and
-- reloads, instead of saving them back.
UPDATE services_version SET version = version + 1, write_id = NULL
  WHERE id = 1 AND EXISTS (SELECT 1 FROM services WHERE icon IS NOT NULL);
