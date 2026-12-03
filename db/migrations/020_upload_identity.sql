-- Additive: existing archive identities, filenames and bytes are unchanged.
ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS upload_client_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS assets_upload_client_unique ON public.assets(workspace_id,upload_client_id) WHERE upload_client_id IS NOT NULL;
