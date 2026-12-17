# n8n fijado a la versión que hoy resuelve `latest` (stable) + digest
# (OWASP M9): actualizar es un cambio revisado, no lo que haya ese día.
FROM ghcr.io/n8n-io/n8n:3.6.4@sha256:c2539249dee5873adad75a8e4ffb9fbe58e1de9a1ddb92991e50e7fd405c47a0

USER root

RUN mkdir -p /home/node/.n8n && chown -R node:node /home/node/.n8n

USER node

EXPOSE 5678
