CREATE TABLE IF NOT EXISTS uml_context_maps (
 file_id uuid PRIMARY KEY REFERENCES uml_context_files(id) ON DELETE CASCADE,
 provider text NOT NULL, model text NOT NULL,
 status text NOT NULL CHECK(status IN ('computing','ready','failed')),
 page_count integer NOT NULL CHECK(page_count>0),
 input_tokens bigint, error text, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS uml_context_map_pages (
 file_id uuid NOT NULL REFERENCES uml_context_maps(file_id) ON DELETE CASCADE,
 page integer NOT NULL CHECK(page>0), info jsonb NOT NULL,
 PRIMARY KEY(file_id,page)
);
