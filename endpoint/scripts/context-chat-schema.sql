CREATE TABLE IF NOT EXISTS uml_context_chat_messages (
 id bigserial PRIMARY KEY,
 file_id uuid NOT NULL REFERENCES uml_context_files(id) ON DELETE CASCADE,
 data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS uml_context_chat_messages_file_id_idx ON uml_context_chat_messages(file_id, id);
