ALTER TABLE uml_endpoints ADD COLUMN IF NOT EXISTS file_access text NOT NULL DEFAULT 'none' CHECK (file_access IN ('none', 'all', 'selected'));
CREATE TABLE IF NOT EXISTS uml_endpoint_context_files (
 endpoint_id text NOT NULL REFERENCES uml_endpoints(id) ON DELETE CASCADE,
 file_id uuid NOT NULL REFERENCES uml_context_files(id) ON DELETE CASCADE,
 PRIMARY KEY (endpoint_id, file_id)
);
