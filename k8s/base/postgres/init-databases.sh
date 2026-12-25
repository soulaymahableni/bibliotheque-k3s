#!/bin/sh
# Exécuté une seule fois, à la création du volume.
# Chaque service a sa base et son utilisateur : aucun ne lit les données de l'autre.
set -e # sans -u : ce fichier est « sourcé » par le script de l'image

create() {
  psql -v ON_ERROR_STOP=1 -v name="$1" -v password="$2" --username postgres <<'SQL'
CREATE ROLE :"name" LOGIN PASSWORD :'password';
CREATE DATABASE :"name" OWNER :"name";
REVOKE ALL ON DATABASE :"name" FROM PUBLIC;
SQL
}

create auth "${AUTH_DB_PASSWORD:?}"
create loan "${LOAN_DB_PASSWORD:?}"
