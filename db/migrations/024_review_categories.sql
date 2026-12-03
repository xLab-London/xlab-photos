-- Read-time classification preserves every historical review row and reason.
CREATE FUNCTION private.has_missing_required_fields(kind text,entity uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE WHEN kind='asset' THEN EXISTS(SELECT 1 FROM public.assets a WHERE a.id=entity AND a.deleted_at IS NULL)
             WHEN kind='event' THEN EXISTS(SELECT 1 FROM public.events e WHERE e.id=entity) ELSE false END
 AND EXISTS(SELECT 1 FROM public.custom_field_definitions d WHERE d.entity_type::text=kind AND d.required AND
 CASE WHEN kind='event' AND d.key='company' THEN EXISTS(SELECT 1 FROM public.events e WHERE e.id=entity AND coalesce(trim(e.company),'')='')
      WHEN kind='event' AND d.key='instructor' THEN EXISTS(SELECT 1 FROM public.events e WHERE e.id=entity AND coalesce(trim(e.instructor),'')='')
      ELSE NOT EXISTS(SELECT 1 FROM public.custom_field_values v WHERE v.field_id=d.id AND v.entity_id=entity AND (coalesce(trim(v.value_text),'')<>'' OR v.value_number IS NOT NULL OR v.value_date IS NOT NULL OR v.value_boolean IS NOT NULL)) END)
$$;
CREATE FUNCTION private.review_category(reason text,kind text,entity uuid) RETURNS text LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE
 WHEN kind='asset' AND NOT EXISTS(SELECT 1 FROM public.assets a WHERE a.id=entity AND a.deleted_at IS NULL) THEN 'history'
 WHEN kind='event' AND NOT EXISTS(SELECT 1 FROM public.events e WHERE e.id=entity) THEN 'history'
 WHEN reason IN ('upload_failed','storage_object_missing','thumbnail_generation_failed','filename_conflict') THEN 'technical'
 WHEN reason='missing_event_name' AND EXISTS(SELECT 1 FROM public.events e WHERE e.id=entity AND coalesce(trim(e.event_name),'')='') THEN 'metadata'
 WHEN reason IN ('missing_company','missing_instructor') AND EXISTS(SELECT 1 FROM public.custom_field_definitions d WHERE d.entity_type::text=kind AND d.required AND d.key=CASE reason WHEN 'missing_company' THEN 'company' ELSE 'instructor' END) AND private.has_missing_required_fields(kind,entity) THEN 'metadata'
 WHEN reason='missing_required_field' AND private.has_missing_required_fields(kind,entity) THEN 'metadata'
 ELSE 'history' END
$$;
