-- Migration: Add SARA Agents tables
-- Run this SQL directly on your CockroachDB database

-- Create sara_agents table
CREATE TABLE IF NOT EXISTS sara_agents (
  id STRING PRIMARY KEY DEFAULT gen_random_uuid()::STRING,
  user_id STRING NOT NULL,
  name STRING NOT NULL,
  description STRING,
  saved_query_id STRING,
  query_text STRING,
  data_source_id STRING NOT NULL,
  data_source_type STRING NOT NULL,
  frequency STRING NOT NULL,
  output_type STRING NOT NULL,
  notify_on_run BOOLEAN NOT NULL DEFAULT FALSE,
  notify_email STRING,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Create index on user_id for fast lookups
CREATE INDEX IF NOT EXISTS sara_agents_user_id_idx ON sara_agents (user_id);

-- Create sara_agent_runs table
CREATE TABLE IF NOT EXISTS sara_agent_runs (
  id STRING PRIMARY KEY DEFAULT gen_random_uuid()::STRING,
  agent_id STRING NOT NULL,
  ran_at TIMESTAMP NOT NULL DEFAULT NOW(),
  row_count INT,
  output_type STRING NOT NULL,
  result_data STRING NOT NULL,
  result_meta STRING,
  status STRING NOT NULL DEFAULT 'success',
  error_message STRING,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Create indexes on sara_agent_runs for fast lookups
CREATE INDEX IF NOT EXISTS sara_agent_runs_agent_id_ran_at_idx ON sara_agent_runs (agent_id, ran_at DESC);

-- Add foreign key constraints
-- Note: Adjust these if your database setup requires different constraint names
ALTER TABLE sara_agents ADD CONSTRAINT IF NOT EXISTS sara_agents_user_id_fkey 
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE sara_agent_runs ADD CONSTRAINT IF NOT EXISTS sara_agent_runs_agent_id_fkey 
  FOREIGN KEY (agent_id) REFERENCES sara_agents(id) ON DELETE CASCADE;

-- Verify tables were created
-- SELECT table_name FROM information_schema.tables 
-- WHERE table_schema = 'public' AND table_name IN ('sara_agents', 'sara_agent_runs');

