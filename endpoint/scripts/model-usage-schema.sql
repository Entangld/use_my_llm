CREATE TABLE IF NOT EXISTS uml_model_usage (
 id uuid PRIMARY KEY,
 log_id text REFERENCES uml_logs(id) ON DELETE SET NULL,
 operation text NOT NULL,
 provider text NOT NULL,
 model text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reported','unavailable')),
 input_tokens bigint,
 output_tokens bigint,
 reasoning_tokens bigint,
 search_calls bigint,
 search_queries bigint,
 price_snapshot jsonb,
 estimated_cost numeric,
 estimate_complete boolean NOT NULL DEFAULT false,
 estimate_notes text[] NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS uml_model_usage_log_id_idx ON uml_model_usage(log_id);
CREATE INDEX IF NOT EXISTS uml_model_usage_created_at_idx ON uml_model_usage(created_at DESC);
ALTER TABLE uml_model_usage ADD COLUMN IF NOT EXISTS cache_read_tokens bigint;
ALTER TABLE uml_model_usage ADD COLUMN IF NOT EXISTS cache_write_5m_tokens bigint;
ALTER TABLE uml_model_usage ADD COLUMN IF NOT EXISTS cache_write_1h_tokens bigint;
ALTER TABLE uml_model_usage ADD COLUMN IF NOT EXISTS cache_write_30m_tokens bigint;
ALTER TABLE uml_model_usage ADD COLUMN IF NOT EXISTS cache_write_12h_tokens bigint;
