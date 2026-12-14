BEGIN;
ALTER TABLE public."AJINE_Master_Releases"
  ADD COLUMN IF NOT EXISTS collection_serial_prefix text,
  ADD COLUMN IF NOT EXISTS collection_serial_first text,
  ADD COLUMN IF NOT EXISTS collection_serial_last text,
  ADD COLUMN IF NOT EXISTS collection_serial_count bigint;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='ajine_master_releases_collection_serial_count_positive'
  ) THEN
    ALTER TABLE public."AJINE_Master_Releases"
      ADD CONSTRAINT ajine_master_releases_collection_serial_count_positive
      CHECK (collection_serial_count IS NULL OR collection_serial_count > 0);
  END IF;
END $$;
COMMIT;
