-- Migration: Add columnOrder and sortState columns to dashboard_widgets table
-- Run this SQL directly on your PostgreSQL/CockroachDB database

-- Add columnOrder column (nullable, as it's optional)
ALTER TABLE dashboard_widgets ADD COLUMN IF NOT EXISTS column_order TEXT;

-- Add sortState column (nullable, as it's optional)
ALTER TABLE dashboard_widgets ADD COLUMN IF NOT EXISTS sort_state TEXT;

-- Verify the columns were added
-- SELECT column_name, data_type, is_nullable 
-- FROM information_schema.columns 
-- WHERE table_name = 'dashboard_widgets' AND column_name IN ('column_order', 'sort_state');

