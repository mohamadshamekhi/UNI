#!/bin/sh
# Runs once, on an empty data volume: the request role (no RLS bypass) and the background role,
# with passwords from the environment (never the development ones).
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE ROLE uni_app LOGIN PASSWORD '${UNI_APP_PASSWORD}' NOBYPASSRLS;
CREATE ROLE uni_system LOGIN PASSWORD '${UNI_SYSTEM_PASSWORD}' BYPASSRLS;
GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO uni_app, uni_system;
SQL
