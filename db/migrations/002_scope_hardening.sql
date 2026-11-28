CREATE FUNCTION private.enforce_single_archive() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 PERFORM pg_advisory_xact_lock(700329118);
 IF private.is_community() AND EXISTS(SELECT 1 FROM public.workspaces) THEN RAISE EXCEPTION 'Community has one archive'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER single_community_archive BEFORE INSERT ON public.workspaces FOR EACH ROW EXECUTE FUNCTION private.enforce_single_archive();

REVOKE ALL ON FUNCTION private.enforce_single_archive() FROM PUBLIC;
