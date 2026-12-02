#!/usr/bin/env bash
# Arrête AUBE NOUVELLE ARCHIVES. Les données (base, fichiers) sont conservées.
set -euo pipefail
cd "$(dirname "$0")"
docker compose --env-file .env -f docker-compose.yml down
echo "Arrêté. Données conservées ; relancez avec : bash deploy/lancer-test.sh"
