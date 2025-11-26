-- Migration: Add notes column to dashboard_widgets table
-- Run this SQL directly on your PostgreSQL/CockroachDB database

-- Add notes column (nullable, as it's optional)
ALTER TABLE dashboard_widgets ADD COLUMN IF NOT EXISTS notes TEXT;

-- Verify the column was added
-- SELECT column_name, data_type, is_nullable 
-- FROM information_schema.columns 
-- WHERE table_name = 'dashboard_widgets' AND column_name = 'notes';





