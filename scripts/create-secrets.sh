#!/usr/bin/env bash
# Crée les Secrets Kubernetes avec des valeurs aléatoires. Rien n'est écrit sur le disque.
set -euo pipefail
NS=bibliocloud
KUBECTL=${KUBECTL:-kubectl}
ADMIN_EMAIL=${ADMIN_EMAIL:-admin@bibliocloud.local}

$KUBECTL apply -f "$(dirname "$0")/../k8s/base/namespace.yaml"

# Les mots de passe sont enregistrés dans les volumes des bases au premier démarrage :
# les régénérer couperait l'accès aux données.
if $KUBECTL -n "$NS" get secret postgres >/dev/null 2>&1; then
  echo "Les Secrets existent déjà, rien n'est modifié."
  exit 0
fi

random() { openssl rand -hex "${1:-24}"; }
AUTH_DB=$(random) LOAN_DB=$(random) CATALOG_DB=$(random)

secret() { # secret <nom> <CLE=valeur>...
  local name=$1 pair; shift
  printf -- '---\napiVersion: v1\nkind: Secret\nmetadata:\n  name: %s\n  namespace: %s\nstringData:\n' "$name" "$NS"
  for pair in "$@"; do printf '  %s: "%s"\n' "${pair%%=*}" "${pair#*=}"; done
}

{
  secret jwt "JWT_SECRET=$(random 32)"
  secret internal-api "INTERNAL_API_KEY=$(random 32)"
  secret auth-service "DATABASE_URL=postgres://auth:$AUTH_DB@postgres:5432/auth" \
    "ADMIN_EMAIL=$ADMIN_EMAIL" "ADMIN_PASSWORD=${ADMIN_PASSWORD:-$(random 10)}"
  secret loan-service "DATABASE_URL=postgres://loan:$LOAN_DB@postgres:5432/loan"
  secret catalog-service "MONGO_URL=mongodb://catalog:$CATALOG_DB@mongo:27017/catalog?authSource=catalog"
  secret mongo "MONGO_INITDB_ROOT_USERNAME=root" "MONGO_INITDB_ROOT_PASSWORD=$(random)" "CATALOG_DB_PASSWORD=$CATALOG_DB"
  # En dernier : sa présence indique que tous les autres sont créés
  secret postgres "POSTGRES_PASSWORD=$(random)" "AUTH_DB_PASSWORD=$AUTH_DB" "LOAN_DB_PASSWORD=$LOAN_DB"
} | $KUBECTL apply -f -

cat <<MSG

Compte administrateur : $ADMIN_EMAIL
Afficher son mot de passe :
  kubectl -n $NS get secret auth-service -o jsonpath='{.data.ADMIN_PASSWORD}' | base64 -d; echo
MSG
