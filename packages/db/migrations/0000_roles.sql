CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'callcenter_migrator') THEN
    CREATE ROLE callcenter_migrator NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'callcenter_auth') THEN
    CREATE ROLE callcenter_auth NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'callcenter_app') THEN
    CREATE ROLE callcenter_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'callcenter_worker') THEN
    CREATE ROLE callcenter_worker NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'callcenter_dispatcher') THEN
    CREATE ROLE callcenter_dispatcher NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'callcenter_readonly') THEN
    CREATE ROLE callcenter_readonly NOLOGIN;
  END IF;
END
$$;

ALTER ROLE callcenter_app NOBYPASSRLS;
ALTER ROLE callcenter_worker NOBYPASSRLS;
ALTER ROLE callcenter_dispatcher NOBYPASSRLS;
ALTER ROLE callcenter_readonly NOBYPASSRLS;

GRANT USAGE ON SCHEMA public TO callcenter_auth, callcenter_app, callcenter_worker, callcenter_dispatcher, callcenter_readonly;
