ALTER TABLE uml_endpoints ADD COLUMN IF NOT EXISTS paused boolean NOT NULL DEFAULT false;
-- Preserve the violation behavior of existing endpoints; new endpoints default to pause.
ALTER TABLE uml_endpoints ADD COLUMN IF NOT EXISTS revoke_on_violation boolean NOT NULL DEFAULT true;
ALTER TABLE uml_endpoints ALTER COLUMN revoke_on_violation SET DEFAULT false;
