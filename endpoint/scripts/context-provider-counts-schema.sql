CREATE TABLE IF NOT EXISTS uml_context_provider_counts (
 file_id uuid NOT NULL REFERENCES uml_context_files(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK(provider IN ('openai','anthropic','gemini')),
 count_model text NOT NULL,
 input_tokens bigint CHECK(input_tokens >= 0),
 error text,
 counted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(file_id,provider)
);
INSERT INTO uml_context_provider_counts(file_id,provider,count_model,input_tokens,error,counted_at)
SELECT DISTINCT ON (file_id,provider) file_id,provider,model,input_tokens,error,counted_at
FROM uml_context_model_counts WHERE provider IN ('openai','anthropic','gemini')
ORDER BY file_id,provider,counted_at DESC,model
ON CONFLICT(file_id,provider) DO NOTHING;
