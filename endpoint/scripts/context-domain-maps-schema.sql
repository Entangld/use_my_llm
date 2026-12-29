ALTER TABLE uml_context_maps ADD COLUMN IF NOT EXISTS map_type text NOT NULL DEFAULT 'page';
CREATE TABLE IF NOT EXISTS uml_context_map_domains (
 file_id uuid NOT NULL REFERENCES uml_context_maps(file_id) ON DELETE CASCADE,
 start_page integer NOT NULL CHECK(start_page>0),
 end_page integer NOT NULL CHECK(end_page>=start_page),
 name text NOT NULL, topics jsonb NOT NULL,
 PRIMARY KEY(file_id,start_page)
);
