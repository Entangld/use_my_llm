CREATE TABLE IF NOT EXISTS uml_context_auto_map (
 id integer PRIMARY KEY CHECK (id=1),
 provider text NOT NULL CHECK (provider IN ('openai','anthropic','gemini')),
 model text NOT NULL,
 FOREIGN KEY (provider,model) REFERENCES uml_models(provider,model) ON DELETE RESTRICT
);
