CREATE TABLE public.media_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL DEFAULT private.current_workspace_id(),
 user_id uuid NOT NULL DEFAULT private.current_user_id() REFERENCES public.profiles(id),
 asset_id uuid NOT NULL,
 operation text NOT NULL CHECK(operation IN ('thumbnail','compress')),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(asset_id,operation),
 FOREIGN KEY(workspace_id,asset_id) REFERENCES public.assets(workspace_id,id) ON DELETE CASCADE
);
ALTER TABLE public.media_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY media_outbox_staff ON public.media_outbox USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id) AND user_id=private.current_user_id());
