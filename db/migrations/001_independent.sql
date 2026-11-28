-- xLab Photos independent PostgreSQL baseline. Apply to an empty target only.
CREATE SCHEMA IF NOT EXISTS private;
-- Photos by xLab — initial schema
-- Privileged access is via the service role from Next.js server code only.
-- Anonymous and authenticated roles have no table policies (RLS enabled, deny-by-default).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

CREATE TYPE public.event_status AS ENUM ('active', 'archived', 'draft');
CREATE TYPE public.asset_status AS ENUM ('ready', 'pending', 'missing', 'error');
CREATE TYPE public.media_type AS ENUM ('photo', 'video', 'other');
CREATE TYPE public.job_type AS ENUM (
  'upload',
  'thumbnail_generation',
  'rename',
  'move',
  'bulk_rename',
  'bulk_move',
  'bulk_metadata_update',
  'migration_import',
  'upscale', 'ai_analyze', 'compress', 'drive_import'
);
CREATE TYPE public.job_status AS ENUM (
  'queued',
  'processing',
  'completed',
  'completed_with_errors',
  'failed'
);
CREATE TYPE public.review_reason AS ENUM (
  'missing_company',
  'missing_event_name',
  'missing_date',
  'missing_instructor',
  'filename_conflict',
  'upload_failed',
  'storage_object_missing',
  'import_mapping_problem',
  'unknown_file_type',
  'thumbnail_generation_failed', 'missing_required_field'
);
CREATE TYPE public.activity_action AS ENUM (
  'upload',
  'rename',
  'move',
  'tag_added',
  'tag_removed',
  'collection_created',
  'collection_updated',
  'event_created',
  'event_updated',
  'favourite',
  'migration_completed',
  'review_resolved'
);
CREATE TYPE public.entity_type AS ENUM ('asset', 'event', 'collection', 'job', 'system');
CREATE TYPE public.derivative_type AS ENUM ('thumbnail', 'web_optimised', 'upscaled_2x', 'upscaled_4x');
CREATE TYPE public.review_entity_type AS ENUM ('asset', 'event');
CREATE TYPE public.legacy_source AS ENUM ('google_drive');

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- events
-- ---------------------------------------------------------------------------

CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company text NOT NULL,
  event_name text NOT NULL,
  start_date date,
  end_date date,
  year integer GENERATED ALWAYS AS (
    CASE WHEN start_date IS NULL THEN NULL ELSE EXTRACT(YEAR FROM start_date)::integer END
  ) STORED,
  instructor text,
  details text,
  status public.event_status NOT NULL DEFAULT 'active',
  sequence_counter integer NOT NULL DEFAULT 0 CHECK (sequence_counter >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX events_company_idx ON public.events (company);
CREATE INDEX events_year_idx ON public.events (year);
CREATE INDEX events_start_date_idx ON public.events (start_date);
CREATE INDEX events_status_idx ON public.events (status);
CREATE INDEX events_created_at_idx ON public.events (created_at DESC);

CREATE TRIGGER events_set_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- tags
-- ---------------------------------------------------------------------------

CREATE TABLE public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tags_name_unique UNIQUE (name)
);

CREATE INDEX tags_name_idx ON public.tags (name);

-- ---------------------------------------------------------------------------
-- assets
-- ---------------------------------------------------------------------------

CREATE TABLE public.assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid REFERENCES public.events (id) ON DELETE RESTRICT,
  storage_bucket text NOT NULL DEFAULT 'media',
  storage_path text NOT NULL,
  original_filename text NOT NULL,
  display_filename text NOT NULL,
  mime_type text NOT NULL,
  media_type public.media_type NOT NULL DEFAULT 'photo',
  file_extension text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0 CHECK (file_size >= 0),
  width integer,
  height integer,
  duration numeric,
  is_favourite boolean NOT NULL DEFAULT false,
  status public.asset_status NOT NULL DEFAULT 'pending',
  sequence_number integer NOT NULL CHECK (sequence_number > 0),
  parent_asset_id uuid REFERENCES public.assets (id) ON DELETE SET NULL,
  derivative_type public.derivative_type,
  ai_description text,
  ai_processed_at timestamptz,
  legacy_source public.legacy_source,
  legacy_source_id text,
  legacy_source_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assets_event_sequence_unique UNIQUE (event_id, sequence_number),
  CONSTRAINT assets_storage_path_unique UNIQUE (storage_bucket, storage_path)
);

CREATE INDEX assets_event_id_idx ON public.assets (event_id);
CREATE INDEX assets_media_type_idx ON public.assets (media_type);
CREATE INDEX assets_is_favourite_idx ON public.assets (is_favourite) WHERE is_favourite = true;
CREATE INDEX assets_created_at_idx ON public.assets (created_at DESC);
CREATE INDEX assets_status_idx ON public.assets (status);
CREATE INDEX assets_display_filename_idx ON public.assets (display_filename);

CREATE TRIGGER assets_set_updated_at
  BEFORE UPDATE ON public.assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Junction tables
-- ---------------------------------------------------------------------------

CREATE TABLE public.event_tags (
  event_id uuid REFERENCES public.events (id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.tags (id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, tag_id)
);

CREATE INDEX event_tags_tag_id_idx ON public.event_tags (tag_id);

CREATE TABLE public.asset_tags (
  asset_id uuid NOT NULL REFERENCES public.assets (id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.tags (id) ON DELETE CASCADE,
  PRIMARY KEY (asset_id, tag_id)
);

CREATE INDEX asset_tags_tag_id_idx ON public.asset_tags (tag_id);

CREATE TABLE public.collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  cover_asset_id uuid REFERENCES public.assets (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX collections_created_at_idx ON public.collections (created_at DESC);

CREATE TRIGGER collections_set_updated_at
  BEFORE UPDATE ON public.collections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.collection_assets (
  collection_id uuid NOT NULL REFERENCES public.collections (id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.assets (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, asset_id)
);

CREATE INDEX collection_assets_asset_id_idx ON public.collection_assets (asset_id);

-- ---------------------------------------------------------------------------
-- processing_jobs / review_items / activity_logs / asset_derivatives
-- ---------------------------------------------------------------------------

CREATE TABLE public.processing_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type public.job_type NOT NULL,
  status public.job_status NOT NULL DEFAULT 'queued',
  progress_current integer NOT NULL DEFAULT 0 CHECK (progress_current >= 0),
  progress_total integer NOT NULL DEFAULT 0 CHECK (progress_total >= 0),
  error_count integer NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX processing_jobs_status_idx ON public.processing_jobs (status);
CREATE INDEX processing_jobs_created_at_idx ON public.processing_jobs (created_at DESC);
CREATE INDEX processing_jobs_type_idx ON public.processing_jobs (type);

CREATE TABLE public.review_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reason public.review_reason NOT NULL,
  entity_type public.review_entity_type NOT NULL,
  entity_id uuid NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved boolean NOT NULL DEFAULT false,
  resolved_at timestamptz
);

CREATE INDEX review_items_resolved_idx ON public.review_items (resolved) WHERE resolved = false;
CREATE INDEX review_items_entity_idx ON public.review_items (entity_type, entity_id);
CREATE INDEX review_items_created_at_idx ON public.review_items (created_at DESC);

CREATE TABLE public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type public.activity_action NOT NULL,
  entity_type public.entity_type NOT NULL,
  entity_id uuid,
  description text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX activity_logs_created_at_idx ON public.activity_logs (created_at DESC);
CREATE INDEX activity_logs_action_type_idx ON public.activity_logs (action_type);
CREATE INDEX activity_logs_entity_idx ON public.activity_logs (entity_type, entity_id);

CREATE TABLE public.asset_derivatives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id uuid NOT NULL REFERENCES public.assets (id) ON DELETE CASCADE,
  type public.derivative_type NOT NULL,
  storage_bucket text NOT NULL DEFAULT 'media',
  storage_path text NOT NULL,
  mime_type text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0 CHECK (file_size >= 0),
  width integer,
  height integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT asset_derivatives_asset_type_unique UNIQUE (asset_id, type),
  CONSTRAINT asset_derivatives_storage_path_unique UNIQUE (storage_bucket, storage_path)
);

CREATE INDEX asset_derivatives_asset_id_idx ON public.asset_derivatives (asset_id);

-- ---------------------------------------------------------------------------
-- Concurrency-safe sequence allocation
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.allocate_event_sequences(p_event_id uuid, p_count integer)
RETURNS integer[]
LANGUAGE plpgsql
AS $$
DECLARE
  start_seq integer;
  result integer[];
  i integer;
BEGIN
  IF p_count IS NULL OR p_count < 1 THEN
    RAISE EXCEPTION 'p_count must be >= 1';
  END IF;

  SELECT sequence_counter
  INTO start_seq
  FROM public.events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event % not found', p_event_id;
  END IF;

  UPDATE public.events
  SET sequence_counter = sequence_counter + p_count
  WHERE id = p_event_id;

  result := ARRAY[]::integer[];
  FOR i IN 1..p_count LOOP
    result := array_append(result, start_seq + i);
  END LOOP;

  RETURN result;
END;
$$;

-- ---------------------------------------------------------------------------
-- App settings (naming rules)
-- ---------------------------------------------------------------------------


CREATE TABLE public.auth_user (id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, "emailVerified" boolean NOT NULL DEFAULT false, image text, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.auth_session (id uuid PRIMARY KEY, "expiresAt" timestamptz NOT NULL, token text NOT NULL UNIQUE, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(), "ipAddress" text, "userAgent" text, "userId" uuid NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE);
CREATE INDEX auth_session_user_idx ON public.auth_session("userId");
CREATE TABLE public.auth_account (id uuid PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL, "userId" uuid NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text, password text, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(), UNIQUE("providerId", "accountId"));
CREATE INDEX auth_account_user_idx ON public.auth_account("userId");
CREATE TABLE public.auth_verification (id uuid PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now());
CREATE INDEX auth_verification_identifier_idx ON public.auth_verification(identifier);
CREATE TABLE public.profiles (id uuid PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, email text NOT NULL, display_name text, role text NOT NULL DEFAULT 'standard', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.workspaces (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, slug text NOT NULL UNIQUE, plan text NOT NULL DEFAULT 'pilot', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.workspace_memberships (workspace_id uuid NOT NULL REFERENCES workspaces(id), user_id uuid NOT NULL REFERENCES profiles(id), role text NOT NULL DEFAULT 'member' CHECK(role IN ('owner','admin','member')), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,user_id));
CREATE INDEX memberships_user_idx ON public.workspace_memberships(user_id,workspace_id);
CREATE TABLE public.workspace_limits (workspace_id uuid PRIMARY KEY REFERENCES workspaces(id), max_workspaces integer NOT NULL DEFAULT 1, max_members integer, max_storage_bytes bigint, ai_credits bigint NOT NULL DEFAULT 0);
CREATE TABLE private.installation (id integer PRIMARY KEY CHECK(id=1), edition text NOT NULL CHECK(edition IN ('community','cloud')));
INSERT INTO private.installation VALUES (1,'community');
CREATE FUNCTION private.current_user_id() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id',true),'')::uuid $$;
CREATE FUNCTION private.current_workspace_id() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.workspace_id',true),'')::uuid $$;
CREATE FUNCTION private.is_community() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT edition='community' FROM private.installation WHERE id=1 $$;
CREATE FUNCTION private.is_member(w uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.workspace_memberships m WHERE m.workspace_id=w AND m.user_id=private.current_user_id()) $$;
CREATE FUNCTION private.is_staff(w uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT private.is_member(w) $$;
CREATE TABLE public.app_settings (workspace_id uuid NOT NULL REFERENCES workspaces(id), key text NOT NULL, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,key));
CREATE TABLE public.collection_members (workspace_id uuid NOT NULL REFERENCES workspaces(id), collection_id uuid NOT NULL REFERENCES collections(id) ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, access_level text NOT NULL CHECK(access_level IN ('view','download')), granted_by uuid REFERENCES profiles(id), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(collection_id,user_id));
CREATE TABLE public.asset_favourites (asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(asset_id,user_id));
ALTER TABLE public.events ADD COLUMN legacy_source public.legacy_source, ADD COLUMN legacy_source_id text, ADD COLUMN legacy_source_path text;
ALTER TABLE public.activity_logs ADD COLUMN actor_id uuid REFERENCES profiles(id);
CREATE TYPE public.custom_field_entity AS ENUM ('event', 'asset');
CREATE TYPE public.custom_field_type AS ENUM (
  'text',
  'number',
  'date',
  'boolean',
  'single_select',
  'multi_select'
);

CREATE TABLE public.custom_field_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces (id) ON DELETE CASCADE,
  entity_type public.custom_field_entity NOT NULL,
  key text NOT NULL,
  label text NOT NULL,
  field_type public.custom_field_type NOT NULL,
  required boolean NOT NULL DEFAULT false,
  filterable boolean NOT NULL DEFAULT false,
  include_in_filename boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT custom_field_definitions_key_unique UNIQUE (workspace_id, entity_type, key),
  CONSTRAINT custom_field_definitions_key_format CHECK (key ~ '^[a-z][a-z0-9_]*$')
);

CREATE TRIGGER custom_field_definitions_set_updated_at
  BEFORE UPDATE ON public.custom_field_definitions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();



CREATE TABLE public.custom_field_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  field_id uuid NOT NULL REFERENCES public.custom_field_definitions (id) ON DELETE CASCADE,
  value text NOT NULL,
  label text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  CONSTRAINT custom_field_options_value_unique UNIQUE (field_id, value)
);

CREATE TABLE public.custom_field_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  field_id uuid NOT NULL REFERENCES public.custom_field_definitions (id) ON DELETE CASCADE,
  entity_type public.custom_field_entity NOT NULL,
  entity_id uuid NOT NULL,
  value_text text,
  value_number numeric,
  value_date date,
  value_boolean boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT custom_field_values_entity_unique UNIQUE (field_id, entity_id)
);

CREATE INDEX custom_field_values_text_idx ON public.custom_field_values (field_id, value_text);
CREATE INDEX custom_field_values_number_idx ON public.custom_field_values (field_id, value_number);
CREATE INDEX custom_field_values_date_idx ON public.custom_field_values (field_id, value_date);
CREATE INDEX custom_field_values_entity_idx ON public.custom_field_values (entity_type, entity_id);

CREATE TRIGGER custom_field_values_set_updated_at
  BEFORE UPDATE ON public.custom_field_values
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.custom_field_value_options (
  value_id uuid NOT NULL REFERENCES public.custom_field_values (id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES public.custom_field_options (id) ON DELETE CASCADE,
  PRIMARY KEY (value_id, option_id)
);


CREATE TABLE public.asset_generation_metadata (asset_id uuid PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE, origin text NOT NULL DEFAULT 'unknown' CHECK(origin IN ('camera','ai_generated','unknown')), prompt text, model text, seed text, generated_at timestamptz, parameters jsonb NOT NULL DEFAULT '{}');
CREATE TABLE public.ai_annotations (asset_id uuid PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE, tags text[] NOT NULL DEFAULT '{}', description text, provider text NOT NULL, model text NOT NULL, input_hash text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.album_suggestions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE, name text NOT NULL, accepted boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(asset_id,name));
ALTER TABLE public.events ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX events_workspace_idx ON public.events(workspace_id);
ALTER TABLE public.assets ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX assets_workspace_idx ON public.assets(workspace_id);
ALTER TABLE public.tags ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX tags_workspace_idx ON public.tags(workspace_id);
ALTER TABLE public.collections ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX collections_workspace_idx ON public.collections(workspace_id);
ALTER TABLE public.event_tags ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX event_tags_workspace_idx ON public.event_tags(workspace_id);
ALTER TABLE public.asset_tags ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX asset_tags_workspace_idx ON public.asset_tags(workspace_id);
ALTER TABLE public.collection_assets ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX collection_assets_workspace_idx ON public.collection_assets(workspace_id);
ALTER TABLE public.processing_jobs ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX processing_jobs_workspace_idx ON public.processing_jobs(workspace_id);
ALTER TABLE public.review_items ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX review_items_workspace_idx ON public.review_items(workspace_id);
ALTER TABLE public.activity_logs ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX activity_logs_workspace_idx ON public.activity_logs(workspace_id);
ALTER TABLE public.asset_derivatives ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX asset_derivatives_workspace_idx ON public.asset_derivatives(workspace_id);
ALTER TABLE public.asset_favourites ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX asset_favourites_workspace_idx ON public.asset_favourites(workspace_id);
ALTER TABLE public.custom_field_options ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX custom_field_options_workspace_idx ON public.custom_field_options(workspace_id);
ALTER TABLE public.custom_field_values ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX custom_field_values_workspace_idx ON public.custom_field_values(workspace_id);
ALTER TABLE public.custom_field_value_options ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX custom_field_value_options_workspace_idx ON public.custom_field_value_options(workspace_id);
ALTER TABLE public.asset_generation_metadata ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX asset_generation_metadata_workspace_idx ON public.asset_generation_metadata(workspace_id);
ALTER TABLE public.ai_annotations ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX ai_annotations_workspace_idx ON public.ai_annotations(workspace_id);
ALTER TABLE public.album_suggestions ADD COLUMN workspace_id uuid NOT NULL DEFAULT private.current_workspace_id() REFERENCES public.workspaces(id);
CREATE INDEX album_suggestions_workspace_idx ON public.album_suggestions(workspace_id);
ALTER TABLE public.custom_field_definitions ALTER COLUMN workspace_id SET DEFAULT private.current_workspace_id();
ALTER TABLE public.app_settings ALTER COLUMN workspace_id SET DEFAULT private.current_workspace_id();
ALTER TABLE public.collection_members ALTER COLUMN workspace_id SET DEFAULT private.current_workspace_id();

ALTER TABLE public.tags DROP CONSTRAINT tags_name_unique;
ALTER TABLE public.tags ADD UNIQUE(workspace_id,name);
CREATE UNIQUE INDEX events_legacy_unique ON public.events(workspace_id,legacy_source,legacy_source_id) WHERE legacy_source_id IS NOT NULL;
CREATE UNIQUE INDEX assets_legacy_unique ON public.assets(workspace_id,legacy_source,legacy_source_id) WHERE legacy_source_id IS NOT NULL;
CREATE FUNCTION private.can_view_asset(a uuid,w uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT private.is_member(w) $$;
CREATE FUNCTION private.can_view_event(e uuid,w uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT private.is_member(w) $$;
CREATE FUNCTION private.scope_matches(w uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT w=private.current_workspace_id() AND private.is_member(w) $$;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY; ALTER TABLE public.events FORCE ROW LEVEL SECURITY;
CREATE POLICY events_read ON public.events FOR SELECT USING(private.scope_matches(workspace_id) AND private.can_view_event(id,workspace_id));
CREATE POLICY events_insert ON public.events FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY events_update ON public.events FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY events_delete ON public.events FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.assets ENABLE ROW LEVEL SECURITY; ALTER TABLE public.assets FORCE ROW LEVEL SECURITY;
CREATE POLICY assets_read ON public.assets FOR SELECT USING(private.scope_matches(workspace_id) AND private.can_view_asset(id,workspace_id));
CREATE POLICY assets_insert ON public.assets FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY assets_update ON public.assets FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY assets_delete ON public.assets FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY; ALTER TABLE public.tags FORCE ROW LEVEL SECURITY;
CREATE POLICY tags_read ON public.tags FOR SELECT USING(private.scope_matches(workspace_id) AND private.is_member(workspace_id));
CREATE POLICY tags_insert ON public.tags FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY tags_update ON public.tags FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY tags_delete ON public.tags FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY; ALTER TABLE public.collections FORCE ROW LEVEL SECURITY;
CREATE POLICY collections_read ON public.collections FOR SELECT USING(private.scope_matches(workspace_id));
CREATE POLICY collections_insert ON public.collections FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY collections_update ON public.collections FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY collections_delete ON public.collections FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.event_tags ENABLE ROW LEVEL SECURITY; ALTER TABLE public.event_tags FORCE ROW LEVEL SECURITY;
CREATE POLICY event_tags_read ON public.event_tags FOR SELECT USING(private.scope_matches(workspace_id));
CREATE POLICY event_tags_insert ON public.event_tags FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY event_tags_update ON public.event_tags FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY event_tags_delete ON public.event_tags FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.asset_tags ENABLE ROW LEVEL SECURITY; ALTER TABLE public.asset_tags FORCE ROW LEVEL SECURITY;
CREATE POLICY asset_tags_read ON public.asset_tags FOR SELECT USING(private.scope_matches(workspace_id));
CREATE POLICY asset_tags_insert ON public.asset_tags FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY asset_tags_update ON public.asset_tags FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY asset_tags_delete ON public.asset_tags FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.collection_assets ENABLE ROW LEVEL SECURITY; ALTER TABLE public.collection_assets FORCE ROW LEVEL SECURITY;
CREATE POLICY collection_assets_read ON public.collection_assets FOR SELECT USING(private.scope_matches(workspace_id));
CREATE POLICY collection_assets_insert ON public.collection_assets FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY collection_assets_update ON public.collection_assets FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY collection_assets_delete ON public.collection_assets FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.processing_jobs ENABLE ROW LEVEL SECURITY; ALTER TABLE public.processing_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY processing_jobs_read ON public.processing_jobs FOR SELECT USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY processing_jobs_insert ON public.processing_jobs FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY processing_jobs_update ON public.processing_jobs FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY processing_jobs_delete ON public.processing_jobs FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.review_items ENABLE ROW LEVEL SECURITY; ALTER TABLE public.review_items FORCE ROW LEVEL SECURITY;
CREATE POLICY review_items_read ON public.review_items FOR SELECT USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY review_items_insert ON public.review_items FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY review_items_update ON public.review_items FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY review_items_delete ON public.review_items FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY; ALTER TABLE public.activity_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY activity_logs_read ON public.activity_logs FOR SELECT USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY activity_logs_insert ON public.activity_logs FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY activity_logs_update ON public.activity_logs FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY activity_logs_delete ON public.activity_logs FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.asset_derivatives ENABLE ROW LEVEL SECURITY; ALTER TABLE public.asset_derivatives FORCE ROW LEVEL SECURITY;
CREATE POLICY asset_derivatives_read ON public.asset_derivatives FOR SELECT USING(private.scope_matches(workspace_id) AND private.can_view_asset(asset_id,workspace_id));
CREATE POLICY asset_derivatives_insert ON public.asset_derivatives FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY asset_derivatives_update ON public.asset_derivatives FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY asset_derivatives_delete ON public.asset_derivatives FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.asset_favourites ENABLE ROW LEVEL SECURITY; ALTER TABLE public.asset_favourites FORCE ROW LEVEL SECURITY;
CREATE POLICY asset_favourites_read ON public.asset_favourites FOR SELECT USING(private.scope_matches(workspace_id) AND user_id=private.current_user_id() AND private.can_view_asset(asset_id,workspace_id));
CREATE POLICY asset_favourites_insert ON public.asset_favourites FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND user_id=private.current_user_id() AND private.can_view_asset(asset_id,workspace_id));
CREATE POLICY asset_favourites_update ON public.asset_favourites FOR UPDATE USING(private.scope_matches(workspace_id) AND user_id=private.current_user_id() AND private.can_view_asset(asset_id,workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND user_id=private.current_user_id() AND private.can_view_asset(asset_id,workspace_id));
CREATE POLICY asset_favourites_delete ON public.asset_favourites FOR DELETE USING(private.scope_matches(workspace_id) AND user_id=private.current_user_id() AND private.can_view_asset(asset_id,workspace_id));
ALTER TABLE public.custom_field_options ENABLE ROW LEVEL SECURITY; ALTER TABLE public.custom_field_options FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_field_options_read ON public.custom_field_options FOR SELECT USING(private.scope_matches(workspace_id) AND private.is_member(workspace_id));
CREATE POLICY custom_field_options_insert ON public.custom_field_options FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY custom_field_options_update ON public.custom_field_options FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY custom_field_options_delete ON public.custom_field_options FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.custom_field_values ENABLE ROW LEVEL SECURITY; ALTER TABLE public.custom_field_values FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_field_values_read ON public.custom_field_values FOR SELECT USING(private.scope_matches(workspace_id));
CREATE POLICY custom_field_values_insert ON public.custom_field_values FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY custom_field_values_update ON public.custom_field_values FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY custom_field_values_delete ON public.custom_field_values FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.custom_field_value_options ENABLE ROW LEVEL SECURITY; ALTER TABLE public.custom_field_value_options FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_field_value_options_read ON public.custom_field_value_options FOR SELECT USING(private.scope_matches(workspace_id));
CREATE POLICY custom_field_value_options_insert ON public.custom_field_value_options FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY custom_field_value_options_update ON public.custom_field_value_options FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY custom_field_value_options_delete ON public.custom_field_value_options FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.asset_generation_metadata ENABLE ROW LEVEL SECURITY; ALTER TABLE public.asset_generation_metadata FORCE ROW LEVEL SECURITY;
CREATE POLICY asset_generation_metadata_read ON public.asset_generation_metadata FOR SELECT USING(private.scope_matches(workspace_id) AND private.can_view_asset(asset_id,workspace_id));
CREATE POLICY asset_generation_metadata_insert ON public.asset_generation_metadata FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY asset_generation_metadata_update ON public.asset_generation_metadata FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY asset_generation_metadata_delete ON public.asset_generation_metadata FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.ai_annotations ENABLE ROW LEVEL SECURITY; ALTER TABLE public.ai_annotations FORCE ROW LEVEL SECURITY;
CREATE POLICY ai_annotations_read ON public.ai_annotations FOR SELECT USING(private.scope_matches(workspace_id) AND private.can_view_asset(asset_id,workspace_id));
CREATE POLICY ai_annotations_insert ON public.ai_annotations FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY ai_annotations_update ON public.ai_annotations FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY ai_annotations_delete ON public.ai_annotations FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.album_suggestions ENABLE ROW LEVEL SECURITY; ALTER TABLE public.album_suggestions FORCE ROW LEVEL SECURITY;
CREATE POLICY album_suggestions_read ON public.album_suggestions FOR SELECT USING(private.scope_matches(workspace_id) AND private.can_view_asset(asset_id,workspace_id));
CREATE POLICY album_suggestions_insert ON public.album_suggestions FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY album_suggestions_update ON public.album_suggestions FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY album_suggestions_delete ON public.album_suggestions FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.custom_field_definitions ENABLE ROW LEVEL SECURITY; ALTER TABLE public.custom_field_definitions FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_field_definitions_read ON public.custom_field_definitions FOR SELECT USING(private.scope_matches(workspace_id) AND private.is_member(workspace_id));
CREATE POLICY custom_field_definitions_insert ON public.custom_field_definitions FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY custom_field_definitions_update ON public.custom_field_definitions FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY custom_field_definitions_delete ON public.custom_field_definitions FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY; ALTER TABLE public.app_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY app_settings_read ON public.app_settings FOR SELECT USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY app_settings_insert ON public.app_settings FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY app_settings_update ON public.app_settings FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY app_settings_delete ON public.app_settings FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.collection_members ENABLE ROW LEVEL SECURITY; ALTER TABLE public.collection_members FORCE ROW LEVEL SECURITY;
CREATE POLICY collection_members_read ON public.collection_members FOR SELECT USING(private.scope_matches(workspace_id) AND (user_id=private.current_user_id() OR private.is_staff(workspace_id)));
CREATE POLICY collection_members_insert ON public.collection_members FOR INSERT WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY collection_members_update ON public.collection_members FOR UPDATE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id)) WITH CHECK(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
CREATE POLICY collection_members_delete ON public.collection_members FOR DELETE USING(private.scope_matches(workspace_id) AND private.is_staff(workspace_id));
ALTER TABLE public.events ADD UNIQUE(workspace_id,id);
ALTER TABLE public.assets ADD UNIQUE(workspace_id,id);
ALTER TABLE public.tags ADD UNIQUE(workspace_id,id);
ALTER TABLE public.collections ADD UNIQUE(workspace_id,id);
ALTER TABLE public.custom_field_definitions ADD UNIQUE(workspace_id,id);
ALTER TABLE public.custom_field_values ADD UNIQUE(workspace_id,id);
ALTER TABLE public.custom_field_options ADD UNIQUE(workspace_id,id);
ALTER TABLE public.assets ADD CONSTRAINT assets_event_id_tenant_fk FOREIGN KEY(workspace_id,event_id) REFERENCES public.events(workspace_id,id);
ALTER TABLE public.assets ADD CONSTRAINT assets_parent_asset_id_tenant_fk FOREIGN KEY(workspace_id,parent_asset_id) REFERENCES public.assets(workspace_id,id);
ALTER TABLE public.asset_derivatives ADD CONSTRAINT asset_derivatives_asset_id_tenant_fk FOREIGN KEY(workspace_id,asset_id) REFERENCES public.assets(workspace_id,id);
ALTER TABLE public.event_tags ADD CONSTRAINT event_tags_event_id_tenant_fk FOREIGN KEY(workspace_id,event_id) REFERENCES public.events(workspace_id,id);
ALTER TABLE public.event_tags ADD CONSTRAINT event_tags_tag_id_tenant_fk FOREIGN KEY(workspace_id,tag_id) REFERENCES public.tags(workspace_id,id);
ALTER TABLE public.asset_tags ADD CONSTRAINT asset_tags_asset_id_tenant_fk FOREIGN KEY(workspace_id,asset_id) REFERENCES public.assets(workspace_id,id);
ALTER TABLE public.asset_tags ADD CONSTRAINT asset_tags_tag_id_tenant_fk FOREIGN KEY(workspace_id,tag_id) REFERENCES public.tags(workspace_id,id);
ALTER TABLE public.collection_assets ADD CONSTRAINT collection_assets_collection_id_tenant_fk FOREIGN KEY(workspace_id,collection_id) REFERENCES public.collections(workspace_id,id);
ALTER TABLE public.collection_assets ADD CONSTRAINT collection_assets_asset_id_tenant_fk FOREIGN KEY(workspace_id,asset_id) REFERENCES public.assets(workspace_id,id);
ALTER TABLE public.collections ADD CONSTRAINT collections_cover_asset_id_tenant_fk FOREIGN KEY(workspace_id,cover_asset_id) REFERENCES public.assets(workspace_id,id);
ALTER TABLE public.collection_members ADD CONSTRAINT collection_members_collection_id_tenant_fk FOREIGN KEY(workspace_id,collection_id) REFERENCES public.collections(workspace_id,id);
ALTER TABLE public.asset_favourites ADD CONSTRAINT asset_favourites_asset_id_tenant_fk FOREIGN KEY(workspace_id,asset_id) REFERENCES public.assets(workspace_id,id);
ALTER TABLE public.custom_field_options ADD CONSTRAINT custom_field_options_field_id_tenant_fk FOREIGN KEY(workspace_id,field_id) REFERENCES public.custom_field_definitions(workspace_id,id);
ALTER TABLE public.custom_field_values ADD CONSTRAINT custom_field_values_field_id_tenant_fk FOREIGN KEY(workspace_id,field_id) REFERENCES public.custom_field_definitions(workspace_id,id);
ALTER TABLE public.custom_field_value_options ADD CONSTRAINT custom_field_value_options_value_id_tenant_fk FOREIGN KEY(workspace_id,value_id) REFERENCES public.custom_field_values(workspace_id,id);
ALTER TABLE public.custom_field_value_options ADD CONSTRAINT custom_field_value_options_option_id_tenant_fk FOREIGN KEY(workspace_id,option_id) REFERENCES public.custom_field_options(workspace_id,id);
ALTER TABLE public.asset_generation_metadata ADD CONSTRAINT asset_generation_metadata_asset_id_tenant_fk FOREIGN KEY(workspace_id,asset_id) REFERENCES public.assets(workspace_id,id);
ALTER TABLE public.ai_annotations ADD CONSTRAINT ai_annotations_asset_id_tenant_fk FOREIGN KEY(workspace_id,asset_id) REFERENCES public.assets(workspace_id,id);
ALTER TABLE public.album_suggestions ADD CONSTRAINT album_suggestions_asset_id_tenant_fk FOREIGN KEY(workspace_id,asset_id) REFERENCES public.assets(workspace_id,id);

CREATE FUNCTION private.check_field_entity() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
 IF NEW.entity_type='asset' AND NOT EXISTS(SELECT 1 FROM public.assets WHERE id=NEW.entity_id AND workspace_id=NEW.workspace_id) THEN RAISE EXCEPTION 'invalid asset field target'; END IF;
 IF NEW.entity_type='event' AND NOT EXISTS(SELECT 1 FROM public.events WHERE id=NEW.entity_id AND workspace_id=NEW.workspace_id) THEN RAISE EXCEPTION 'invalid event field target'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER field_entity_scope BEFORE INSERT OR UPDATE ON public.custom_field_values FOR EACH ROW EXECUTE FUNCTION private.check_field_entity();
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY; ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;
CREATE POLICY profiles_read ON public.profiles FOR SELECT USING(id=private.current_user_id() OR EXISTS(SELECT 1 FROM public.workspace_memberships m WHERE m.user_id=profiles.id AND m.workspace_id=private.current_workspace_id() AND private.is_staff(m.workspace_id)));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE USING(id=private.current_user_id()) WITH CHECK(id=private.current_user_id());
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY; ALTER TABLE public.workspaces FORCE ROW LEVEL SECURITY;
CREATE POLICY workspaces_read ON public.workspaces FOR SELECT USING(private.is_member(id));
ALTER TABLE public.workspace_memberships ENABLE ROW LEVEL SECURITY; ALTER TABLE public.workspace_memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY memberships_read ON public.workspace_memberships FOR SELECT USING(user_id=private.current_user_id() OR (workspace_id=private.current_workspace_id() AND private.is_staff(workspace_id)));
CREATE POLICY memberships_insert ON public.workspace_memberships FOR INSERT WITH CHECK(workspace_id=private.current_workspace_id() AND private.is_staff(workspace_id));
CREATE POLICY memberships_update ON public.workspace_memberships FOR UPDATE USING(workspace_id=private.current_workspace_id() AND private.is_staff(workspace_id)) WITH CHECK(workspace_id=private.current_workspace_id() AND private.is_staff(workspace_id));
CREATE POLICY memberships_delete ON public.workspace_memberships FOR DELETE USING(workspace_id=private.current_workspace_id() AND private.is_staff(workspace_id));
ALTER TABLE public.workspace_limits ENABLE ROW LEVEL SECURITY; ALTER TABLE public.workspace_limits FORCE ROW LEVEL SECURITY;
CREATE POLICY limits_read ON public.workspace_limits FOR SELECT USING(workspace_id=private.current_workspace_id() AND private.is_staff(workspace_id));
REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
CREATE FUNCTION private.provision_identity(uid uuid, mail text, display text, pass text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 INSERT INTO public.auth_user(id,name,email,"emailVerified") VALUES(uid,display,lower(mail),false);
 INSERT INTO public.auth_account(id,"accountId","providerId","userId",password) VALUES(gen_random_uuid(),uid::text,'credential',uid,pass);
 INSERT INTO public.profiles(id,email,display_name) VALUES(uid,lower(mail),display);
END $$;
REVOKE EXECUTE ON FUNCTION private.provision_identity(uuid,text,text,text) FROM PUBLIC;
