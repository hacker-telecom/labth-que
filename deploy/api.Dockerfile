# syntax=docker/dockerfile:1
# Image de l'API et du worker (même code, commande différente), et des tâches
# d'administration (migrations, création du premier administrateur).
# Construite depuis la racine du dépôt : docker build -f deploy/api.Dockerfile .

# --- Compilation -------------------------------------------------------------------
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 NEXT_TELEMETRY_DISABLED=1 npm_config_fund=false npm_config_audit=false
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY tools/openapi-types/package.json tools/openapi-types/
RUN npm ci --workspace @aube/api --include-workspace-root=false
COPY apps/api apps/api
RUN npm run build --workspace @aube/api

# --- Dépendances de production seules ----------------------------------------------
FROM node:24-bookworm-slim AS deps
WORKDIR /app
ENV npm_config_fund=false npm_config_audit=false
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY tools/openapi-types/package.json tools/openapi-types/
RUN npm ci --workspace @aube/api --include-workspace-root=false --omit=dev \
  && mkdir -p apps/api/node_modules

# --- Exécution ---------------------------------------------------------------------
FROM node:24-bookworm-slim AS runtime
# Outils du worker : texte des PDF (poppler), OCR (Tesseract, français et anglais),
# conversion DOCX → PDF (LibreOffice sans interface), polices pour les conversions.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
     poppler-utils tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng \
     libreoffice-writer-nogui fonts-dejavu-core fonts-liberation2 tini \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY apps/api/package.json ./apps/api/package.json
WORKDIR /app/apps/api
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/main.js"]
