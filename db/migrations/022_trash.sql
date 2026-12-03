ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS deleted_by uuid;
CREATE INDEX IF NOT EXISTS assets_active_created_idx ON public.assets(workspace_id,created_at DESC,id DESC) WHERE deleted_at IS NULL;
ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS erasure_intent_id uuid;
