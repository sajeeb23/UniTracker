-- Runs once on fresh PostgreSQL volume creation
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- Non-superuser application role note:
-- PostgreSQL bypasses RLS only for superusers and BYPASSRLS roles.
-- Even though tables use FORCE ROW LEVEL SECURITY, running the API under a
-- dedicated non-superuser role is recommended in production deployments.
