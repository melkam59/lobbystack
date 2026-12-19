ALTER ROLE callcenter_migrator SET search_path = public, app, pg_catalog;
ALTER ROLE callcenter_auth SET search_path = public, app, pg_catalog;
ALTER ROLE callcenter_app SET search_path = public, app, pg_catalog;
ALTER ROLE callcenter_worker SET search_path = public, app, pg_catalog;
ALTER ROLE callcenter_dispatcher SET search_path = public, app, pg_catalog;
ALTER ROLE callcenter_readonly SET search_path = public, app, pg_catalog;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.outbox_messages TO callcenter_dispatcher;
