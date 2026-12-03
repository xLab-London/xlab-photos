CREATE TABLE public.drive_connections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES workspaces(id),
 user_id uuid NOT NULL DEFAULT private.current_user_id() REFERENCES profiles(id),
 encrypted_tokens text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,user_id)
);
ALTER TABLE public.drive_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drive_connections FORCE ROW LEVEL SECURITY;
CREATE POLICY drive_connection_own ON public.drive_connections USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id) AND user_id=private.current_user_id()) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id) AND user_id=private.current_user_id());
CREATE TABLE public.drive_import_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES workspaces(id),
 user_id uuid NOT NULL DEFAULT private.current_user_id() REFERENCES profiles(id),
 source_file_id text NOT NULL,
 source_version text NOT NULL,
 source_name text NOT NULL,
 asset_id uuid,
 album_id uuid,
 event_id uuid,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','completed','failed')),
 error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,user_id,source_file_id,source_version),
 FOREIGN KEY(workspace_id,asset_id) REFERENCES assets(workspace_id,id) ON DELETE SET NULL (asset_id),
 FOREIGN KEY(workspace_id,album_id) REFERENCES collections(workspace_id,id) ON DELETE SET NULL (album_id),
 FOREIGN KEY(workspace_id,event_id) REFERENCES events(workspace_id,id) ON DELETE SET NULL (event_id)
);
ALTER TABLE public.drive_import_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drive_import_items FORCE ROW LEVEL SECURITY;
CREATE POLICY drive_import_staff ON public.drive_import_items USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id) AND user_id=private.current_user_id());
ALTER TABLE media_outbox DROP CONSTRAINT media_outbox_operation_check;
ALTER TABLE media_outbox ADD CONSTRAINT media_outbox_operation_check CHECK(operation IN ('thumbnail','compress','drive_import'));
