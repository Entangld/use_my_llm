ALTER TABLE uml_logs ADD COLUMN IF NOT EXISTS request_type text;
UPDATE uml_logs SET request_type=CASE WHEN request->>'operation'='image_generation' THEN 'image' ELSE 'text' END WHERE request_type IS NULL;
ALTER TABLE uml_model_usage ADD COLUMN IF NOT EXISTS request_kind text;
