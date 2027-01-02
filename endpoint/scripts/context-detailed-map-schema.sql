-- Existing maps and automatic settings used the detailed review by default.
ALTER TABLE uml_context_maps ADD COLUMN IF NOT EXISTS detailed boolean NOT NULL DEFAULT true;
ALTER TABLE uml_context_maps ALTER COLUMN detailed SET DEFAULT false;
ALTER TABLE uml_context_auto_map ADD COLUMN IF NOT EXISTS detailed boolean NOT NULL DEFAULT true;
ALTER TABLE uml_context_auto_map ALTER COLUMN detailed SET DEFAULT false;
