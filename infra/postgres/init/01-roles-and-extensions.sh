#!/usr/bin/env bash
# Exécuté UNE SEULE FOIS par l'image officielle PostgreSQL, à la création du
# volume de données (répertoire /docker-entrypoint-initdb.d), en superutilisateur.
#
# Crée :
#  - aube_owner : propriétaire du schéma, utilisé uniquement pour les migrations ;
#  - aube_app   : rôle de l'application (droits limités, accordés par la
#                 migration 0002 ; pas de UPDATE/DELETE sur le journal d'audit) ;
#  - la base, et l'extension vector (non « trusted », donc superutilisateur requis).
#
# Variables requises : AUBE_DB_NAME, AUBE_OWNER_PASSWORD, AUBE_APP_PASSWORD.
set -euo pipefail

: "${AUBE_DB_NAME:?AUBE_DB_NAME manquant}"
: "${AUBE_OWNER_PASSWORD:?AUBE_OWNER_PASSWORD manquant}"
: "${AUBE_APP_PASSWORD:?AUBE_APP_PASSWORD manquant}"

psql -v ON_ERROR_STOP=1 \
  --username "${POSTGRES_USER:-postgres}" \
  --dbname postgres \
  --set=db_name="$AUBE_DB_NAME" \
  --set=owner_pw="$AUBE_OWNER_PASSWORD" \
  --set=app_pw="$AUBE_APP_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE aube_owner LOGIN PASSWORD %L', :'owner_pw')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aube_owner') \gexec
SELECT format('CREATE ROLE aube_app LOGIN PASSWORD %L', :'app_pw')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aube_app') \gexec
SELECT format('CREATE DATABASE %I OWNER aube_owner', :'db_name')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'db_name') \gexec
SQL

psql -v ON_ERROR_STOP=1 \
  --username "${POSTGRES_USER:-postgres}" \
  --dbname "$AUBE_DB_NAME" <<'SQL'
CREATE EXTENSION IF NOT EXISTS vector;
-- Le rôle applicatif ne crée aucun objet dans le schéma public.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO aube_owner;
ALTER SCHEMA public OWNER TO aube_owner;
SQL

echo "Base « $AUBE_DB_NAME » initialisée (rôles aube_owner et aube_app, extension vector)."
