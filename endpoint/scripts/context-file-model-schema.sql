CREATE TABLE IF NOT EXISTS uml_context_file_models (
 file_id uuid PRIMARY KEY REFERENCES uml_context_files(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK (provider IN ('openai','anthropic','gemini')),
 model text NOT NULL,
 threshold_percent integer NOT NULL DEFAULT 20 CHECK (threshold_percent BETWEEN 0 AND 100),
 FOREIGN KEY (provider, model) REFERENCES uml_models(provider, model) ON DELETE RESTRICT
);

ALTER TABLE uml_context_file_models ADD COLUMN IF NOT EXISTS threshold_percent integer NOT NULL DEFAULT 20 CHECK (threshold_percent BETWEEN 0 AND 100);

ALTER TABLE uml_context_file_models ALTER COLUMN threshold_percent SET DEFAULT 20;
