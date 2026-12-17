# Imágenes fijadas por versión + digest (OWASP M9).
FROM docker.io/library/node:26.15.0-alpine3.25@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS builder
WORKDIR /app
# pnpm fijado a la versión de packageManager y lockfile congelado: el build
# instala exactamente lo que el lockfile dice, igual que la API.
RUN npm install -g pnpm@12.21.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --cpu=x64 --os=linux
COPY . .
RUN pnpm run build

# nginx sin privilegios (OWASP M9): corre como usuario nginx (uid 101) y
# escucha en 8080 (un usuario sin privilegios no puede abrir el 80). El
# nginx de borde debe hacer proxy a client:8080.
FROM docker.io/nginxinc/nginx-unprivileged:1.31.7-alpine3.24@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
