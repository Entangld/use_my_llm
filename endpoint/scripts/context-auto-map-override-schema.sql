ALTER TABLE uml_context_auto_map ADD COLUMN IF NOT EXISTS use_override boolean NOT NULL DEFAULT false;
ALTER TABLE uml_context_auto_map ADD COLUMN IF NOT EXISTS threshold_percent integer CHECK (threshold_percent BETWEEN 0 AND 100);
