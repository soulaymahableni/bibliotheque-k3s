# BiblioCloud

Application de gestion de bibliothèque : consulter le catalogue, emprunter et rendre des livres, gérer le stock.
Architecture en microservices, conteneurisée et déployée sur un cluster **K3s**.

## Architecture

```mermaid
flowchart LR
  U[Navigateur] --> I[Ingress Traefik]
  I -->|/| F[frontend<br/>React + nginx]
  I -->|/api/auth| A[auth-service<br/>Node.js]
  I -->|/api/books| C[catalog-service<br/>Node.js]
  I -->|/api/loans| L[loan-service<br/>Node.js]
  L -->|réserver / libérer| C
  A --> PA[(PostgreSQL<br/>base auth)]
  L --> PL[(PostgreSQL<br/>base loan)]
  C --> M[(MongoDB<br/>base catalog)]
```

| Composant | Rôle | Base de données |
|---|---|---|
| `frontend` | Interface React, servie par nginx | aucune |
| `auth-service` | Comptes, connexion, jetons JWT | PostgreSQL (SQL) |
| `catalog-service` | Livres, recherche, stock | MongoDB (NoSQL) |
| `loan-service` | Emprunts et retours | PostgreSQL (SQL) |

**Pourquoi deux types de bases ?** Les comptes et les emprunts ont besoin de contraintes fortes (unicité, transactions) : PostgreSQL. Les fiches de livres sont des documents autonomes, au format évolutif : MongoDB. Chaque service possède sa base et n'accède jamais à celle d'un autre.

**Emprunt réparti sur deux bases.** `loan-service` crée un emprunt « pending », réserve un exemplaire auprès de `catalog-service`, puis passe l'emprunt à « active ». En cas d'échec, il annule les étapes faites (saga). La réservation est atomique et idempotente : deux lecteurs ne peuvent pas prendre le dernier exemplaire.

## Déployer sur K3s

Prérequis : une machine Linux avec Docker, `openssl` et K3s.

```bash
# 1. Installer K3s, s'il ne l'est pas déjà
curl -sfL https://get.k3s.io | sh -s - --write-kubeconfig-mode 644
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml

# 2. Construire les images, les importer dans K3s, créer les Secrets et déployer
./scripts/deploy-local.sh

# 3. Vérifier le parcours complet (Node.js 22 ou plus)
node scripts/smoke-test.mjs http://localhost
```

L'application répond sur `http://<adresse-du-nœud>/`. Mot de passe du compte `admin@bibliocloud.local` :

```bash
kubectl -n bibliocloud get secret auth-service -o jsonpath='{.data.ADMIN_PASSWORD}' | base64 -d; echo
```

Tout supprimer, **données comprises** : `kubectl delete namespace bibliocloud`

### En production

1. Pousser une étiquette `v1.0.0` : la CI publie les images sur GHCR. Rendre les paquets publics, ou ajouter un `imagePullSecret`.
2. Dans `k8s/overlays/prod`, remplacer `OWNER` et `bibliocloud.example.com`.
3. Lancer `./scripts/create-secrets.sh`, puis fournir le certificat :
   `kubectl -n bibliocloud create secret tls bibliocloud-tls --cert=tls.crt --key=tls.key` (ou utiliser cert-manager).
4. `kubectl apply -k k8s/overlays/prod`

## Lancer sans Kubernetes

```bash
cp .env.example .env
docker compose up --build
```

Application sur <http://localhost:8080>, administrateur `admin@bibliocloud.local` / `admin-dev-password`.

## Bonnes pratiques Kubernetes appliquées

| Pratique | Où |
|---|---|
| Base commune et variantes local / prod avec Kustomize | `k8s/base`, `k8s/overlays` |
| Conteneurs sans root, système de fichiers en lecture seule, aucune capacité Linux | tous les pods |
| Profil Pod Security « restricted » imposé au namespace | `namespace.yaml` |
| Sondes startup, liveness et readiness séparées | tous les pods |
| CPU et mémoire demandés, mémoire plafonnée | tous les pods |
| Mise à l'échelle automatique, de 2 à 5 pods | `scaling.yaml` |
| Mise à jour sans coupure, arrêt propre, PodDisruptionBudget | `deployment.yaml`, `scaling.yaml` |
| Réseau fermé par défaut, flux ouverts un par un | `network-policies.yaml` |
| StatefulSet et volumes persistants pour les bases | `postgres`, `mongo` |
| Secrets aléatoires, séparés par service, jamais dans Git | `scripts/create-secrets.sh` |
| Configuration séparée du code, avec redéploiement automatique | `configMapGenerator` |
| Un seul point d'entrée, routes internes non exposées | `ingress.yaml` |

La CPU n'est pas plafonnée volontairement : une limite ralentit les pods même quand le nœud est inoccupé.

## API

| Méthode et route | Accès |
|---|---|
| `POST /api/auth/register`, `POST /api/auth/login` | public |
| `GET /api/auth/me` | connecté |
| `GET /api/books?q=&genre=`, `GET /api/books/:id` | public |
| `POST /api/books`, `PUT /api/books/:id`, `DELETE /api/books/:id` | administrateur |
| `GET /api/loans`, `POST /api/loans`, `POST /api/loans/:id/return` | connecté |
| `GET /api/loans/all` | administrateur |

## Tests

Les tests d'intégration utilisent de vraies bases :

```bash
docker run -d --name pg-test -e POSTGRES_PASSWORD=test -p 5432:5432 postgres:17-alpine
docker run -d --name mongo-test -p 27017:27017 mongo:8.0
export TEST_DATABASE_URL=postgres://postgres:test@localhost:5432/postgres TEST_MONGO_URL=mongodb://localhost:27017
for s in auth catalog loan; do (cd services/$s && npm ci && npm test); done
```

La CI (`.github/workflows/ci.yml`) lance ces tests, puis déploie l'application sur un K3s neuf et y rejoue le parcours complet.

## Dépannage

| Symptôme | Cause probable |
|---|---|
| `mongo-0` redémarre en boucle (« Illegal instruction ») | MongoDB 5 et plus exige un processeur avec AVX. Dans une VM, exposer le processeur de l'hôte. |
| `ErrImagePull` sur `bibliocloud/...` | Images non importées : relancer `./scripts/deploy-local.sh` |
| HPA à `<unknown>` | Attendre une à deux minutes que metrics-server collecte ses mesures |
| Un service reste non prêt | `kubectl -n bibliocloud logs deploy/<service>` |

## Limites connues

- PostgreSQL et MongoDB tournent en un seul exemplaire et ne sont pas sauvegardés. En production, prévoir des sauvegardes et un opérateur (CloudNativePG, par exemple).
- Les Secrets Kubernetes sont encodés, pas chiffrés : démarrer K3s avec `--secrets-encryption`.
- Les ISBN du catalogue de démonstration sont donnés à titre d'exemple.

## Déploiement réalisé : cluster K3s de 3 nœuds

| Nœud | Rôle | Adresse |
|---|---|---|
| k3s-master | control-plane | 192.168.56.10 |
| k3s-worker1 | worker | 192.168.56.11 |
| k3s-worker2 | worker | 192.168.56.12 |

Sans registre d'images, les 4 images sont importées sur **chaque** nœud
(`docker save`, `scp`, puis `k3s ctr images import`), car un pod peut démarrer sur n'importe lequel.

### Problème rencontré : PostgreSQL et AppArmor

Sur Ubuntu 26.04, `postgres-0` échouait avec `could not send stop signal: Permission denied`.
Le profil AppArmor de containerd (avant 2.3.8) bloque les signaux entre les processus d'un même conteneur.
Solution : lancer `sudo bash scripts/fix-apparmor.sh` sur chaque nœud. AppArmor reste actif.
