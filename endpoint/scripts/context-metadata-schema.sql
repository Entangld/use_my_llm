ALTER TABLE uml_context_files ADD COLUMN IF NOT EXISTS page_count integer CHECK (page_count > 0);
CREATE TABLE IF NOT EXISTS uml_context_model_counts (
 file_id uuid NOT NULL REFERENCES uml_context_files(id) ON DELETE CASCADE,
 provider text NOT NULL,
 model text NOT NULL,
 input_tokens bigint CHECK (input_tokens >= 0),
 error text,
 counted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(file_id, provider, model)
);
