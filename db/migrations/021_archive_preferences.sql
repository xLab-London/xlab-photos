-- Preserve the experience of every pre-existing archive explicitly. New archives
-- have no row and use the generic defaults. No domain data is transformed.
INSERT INTO public.app_settings(workspace_id,key,value)
SELECT id,'archive_preferences','{"version":1,"eventsEnabled":true,"namingMode":"template","locale":"tr","visibleEventFields":["company","instructor"]}'::jsonb
FROM public.workspaces ON CONFLICT(workspace_id,key) DO NOTHING;
-- Members need presentation preferences, never operator settings or secrets.
ALTER POLICY app_settings_read ON public.app_settings USING(private.scope_matches(workspace_id) AND (private.is_staff(workspace_id) OR (key='archive_preferences' AND private.is_member(workspace_id))));
CREATE POLICY workspace_name_update ON public.workspaces FOR UPDATE USING(private.scope_matches(id) AND private.is_staff(id)) WITH CHECK(private.scope_matches(id) AND private.is_staff(id));
CREATE FUNCTION private.guard_workspace_presentation_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF current_user='xlab_app' AND (to_jsonb(NEW)-'name'-'updated_at') IS DISTINCT FROM (to_jsonb(OLD)-'name'-'updated_at') THEN RAISE EXCEPTION 'Only the workspace name may be changed here'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER workspace_presentation_update BEFORE UPDATE ON public.workspaces FOR EACH ROW EXECUTE FUNCTION private.guard_workspace_presentation_update();
