#!/usr/bin/env bash
# Construit les images, les importe dans K3s et déploie l'application.
# À lancer sur la machine qui héberge K3s, avec Docker installé.
set -euo pipefail
cd "$(dirname "$0")/.."
export KUBECTL=${KUBECTL:-kubectl}
CTR=${CTR:-sudo k3s ctr}

images=()
build() { docker build -t "bibliocloud/$1:local" "$2"; images+=("bibliocloud/$1:local"); }
if [[ "${SKIP_BUILD:-}" != 1 ]]; then
  build frontend frontend
  build auth-service services/auth
  build catalog-service services/catalog
  build loan-service services/loan
  docker save "${images[@]}" | $CTR images import -
fi

./scripts/create-secrets.sh
$KUBECTL apply -k k8s/overlays/local
if [[ "${SKIP_BUILD:-}" != 1 ]]; then
  # L'étiquette « local » ne change pas : on force la prise en compte des nouvelles images
  $KUBECTL -n bibliocloud rollout restart deployment
fi

for workload in statefulset/postgres statefulset/mongo deployment/auth-service \
  deployment/catalog-service deployment/loan-service deployment/frontend; do
  $KUBECTL -n bibliocloud rollout status "$workload" --timeout=300s
done
echo
echo "Application disponible sur http://$($KUBECTL get nodes -o jsonpath='{.items[0].status.addresses[0].address}')/"
