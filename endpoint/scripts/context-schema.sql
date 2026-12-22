CREATE TABLE IF NOT EXISTS uml_context_files (
  id uuid PRIMARY KEY,
  filename text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes < 50000000),
  status text NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'ready')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS uml_context_chunks (
  file_id uuid NOT NULL REFERENCES uml_context_files(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL CHECK (chunk_index >= 0),
  data bytea NOT NULL,
  PRIMARY KEY (file_id, chunk_index)
);
CREATE TABLE IF NOT EXISTS uml_context_provider_files (
  file_id uuid NOT NULL REFERENCES uml_context_files(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('openai', 'anthropic', 'gemini')),
  provider_file_id text NOT NULL,
  uri text,
  expires_at timestamptz,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (file_id, provider)
);
