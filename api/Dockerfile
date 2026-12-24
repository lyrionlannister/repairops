# Imágenes fijadas por versión + digest (OWASP M9): un build trae siempre
# el mismo código base; subir de versión es un cambio revisado, no sorpresa.
FROM docker.io/library/node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS deps

WORKDIR /app

RUN npm install -g corepack && corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .pnpmfile.cjs ./
RUN pnpm install --frozen-lockfile

FROM deps AS build

COPY tsconfig.json ./
COPY src ./src
RUN pnpm build

FROM docker.io/library/node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS runtime

ENV NODE_ENV=production
WORKDIR /app

RUN npm install -g corepack && corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .pnpmfile.cjs ./
RUN pnpm install --prod --frozen-lockfile

COPY --from=build /app/dist ./dist

# Sin privilegios (OWASP M9): el proceso corre como `node`. media-storage es
# lo único que la API escribe en disco (MEDIA_STORAGE=fs); el resto es
# lectura. El CMD llama a node directo (sin pnpm/corepack en runtime: el
# shim de corepack intentaría descargar pnpm como usuario node).
RUN mkdir -p /app/media-storage && chown node:node /app/media-storage
USER node

EXPOSE 3000

CMD ["sh", "-c", "node dist/core/startup/wait-for-dependencies.js && node dist/core/database/run-migrations.js && node dist/index.js"]
