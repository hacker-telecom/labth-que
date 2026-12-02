# syntax=docker/dockerfile:1
# Image du portail Next.js (sortie « standalone »).
# Construite depuis la racine du dépôt : docker build -f deploy/web.Dockerfile .

FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 NEXT_TELEMETRY_DISABLED=1 npm_config_fund=false npm_config_audit=false
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY tools/openapi-types/package.json tools/openapi-types/
RUN npm ci --workspace @aube/web --include-workspace-root=false
COPY apps/web apps/web
RUN NEXT_OUTPUT=standalone npm run build --workspace @aube/web

FROM node:24-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
# Serveur autonome (avec ses seules dépendances), fichiers statiques et ressources
# de la visionneuse PDF (public/pdfjs, copiées au build).
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "apps/web/server.js"]
