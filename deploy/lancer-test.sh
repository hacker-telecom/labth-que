#!/usr/bin/env bash
# Lance AUBE NOUVELLE ARCHIVES dans Docker et ouvre un lien public de test.
# Linux, macOS ou WSL : bash deploy/lancer-test.sh
# Les données sont conservées d'un lancement à l'autre ; le lien public change.
set -euo pipefail
cd "$(dirname "$0")"

die() { printf '\nERREUR : %s\n' "$1" >&2; exit 1; }
compose() { docker compose --env-file .env -f docker-compose.yml "$@"; }
secret() { LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c "$1" || true; }

command -v docker >/dev/null 2>&1 || die "Docker n'est pas installé (https://docs.docker.com/get-docker/)."
docker info >/dev/null 2>&1 || die "Docker ne répond pas : démarrez Docker Desktop (ou le service docker), puis relancez."
docker compose version >/dev/null 2>&1 || die "Docker Compose v2 est requis (commande « docker compose »)."

# 1. Secrets de cette installation, créés une seule fois.
if [ ! -f .env ]; then
  umask 077
  cat > .env <<CONF
# Créé par lancer-test le $(date '+%d/%m/%Y'). Secrets de CETTE installation : ne pas partager.
POSTGRES_PASSWORD=$(secret 32)
AUBE_OWNER_PASSWORD=$(secret 32)
AUBE_APP_PASSWORD=$(secret 32)
IP_HASH_SALT=$(secret 48)
S3_ACCESS_KEY_ID=aube$(secret 16)
S3_SECRET_ACCESS_KEY=$(secret 40)
ADMIN_EMAIL=admin@aube-archives.test
ADMIN_PASSWORD=$(secret 20)
APP_ORIGIN=https://en-attente.invalid
CONF
  echo "Fichier deploy/.env créé (mots de passe aléatoires)."
fi
# shellcheck disable=SC1091
set -a; . ./.env; set +a

echo
echo "[1/4] Construction des images (la première fois : 10 à 30 minutes selon la connexion)…"
compose build

echo
echo "[2/4] Ouverture du lien public…"
compose rm -sf tunnel >/dev/null 2>&1 || true
compose up -d tunnel >/dev/null
URL=""
for _ in $(seq 1 60); do
  URL=$(compose logs tunnel 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -n 1 || true)
  [ -n "$URL" ] && break
  sleep 2
done
[ -n "$URL" ] || die "lien public non obtenu. Détail : docker compose -f deploy/docker-compose.yml logs tunnel"
# L'API n'accepte les formulaires que depuis cette adresse (protection CSRF).
grep -v '^APP_ORIGIN=' .env > .env.tmp && echo "APP_ORIGIN=$URL" >> .env.tmp && mv .env.tmp .env
echo "Lien public : $URL"

echo
echo "[3/4] Démarrage des services (base, stockage, antivirus, API, worker, portail)…"
compose up -d postgres valkey stockage antivirus migrations api worker web nginx
for i in $(seq 1 90); do
  if curl -fsS -o /dev/null http://127.0.0.1:8080/api/health/ready 2>/dev/null; then break; fi
  [ "$i" -eq 90 ] && die "l'application ne répond pas. Détail : docker compose -f deploy/docker-compose.yml ps"
  sleep 5
done

echo
echo "[4/4] Compte administrateur…"
compose run --rm --no-deps -e AUBE_ADMIN_PASSWORD="$ADMIN_PASSWORD" api \
  node dist/scripts/create-admin.js --email "$ADMIN_EMAIL" --first-name Administrateur --last-name Archives --reset-password

cat <<FIN

============================================================
  AUBE NOUVELLE ARCHIVES est en ligne pour les tests

  Lien à partager : $URL
  Administration  : $URL/admin
    adresse       : $ADMIN_EMAIL
    mot de passe  : $ADMIN_PASSWORD

  Le lien fonctionne tant que cet ordinateur et Docker restent allumés.
  L'antivirus télécharge ses signatures au premier lancement (jusqu'à
  15 minutes) : les sujets déposés pendant ce temps sont traités ensuite.
  Arrêter : bash deploy/arreter-test.sh (les données sont conservées).
============================================================
FIN
