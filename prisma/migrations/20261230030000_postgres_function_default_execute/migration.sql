-- Follow-up to 20261230013000_public_rls_revoke_anon_authenticated.
-- PostgreSQL grants EXECUTE on new functions to PUBLIC by global default.
-- Schema-scoped ALTER DEFAULT PRIVILEGES does not replace that global default.
-- This revokes the global PUBLIC EXECUTE default for functions created by postgres,
-- then reasserts public-schema defaults for postgres and service_role.
-- It does not change supabase_admin default privileges.
-- It does not disable RLS or restore anonymous table access.

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO postgres, service_role;
