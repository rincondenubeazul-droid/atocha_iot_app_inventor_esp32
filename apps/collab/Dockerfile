# Servidor de colaboración. Se construye desde la raíz del repositorio:
#   docker build -f apps/collab/Dockerfile .
ARG NODE_IMAGE=node:22-slim

FROM ${NODE_IMAGE} AS build
WORKDIR /repo
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --filter collab...
RUN pnpm --filter collab build \
 && pnpm --filter collab deploy --prod --legacy /out

FROM ${NODE_IMAGE}
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/package.json ./package.json
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/apps/collab/dist ./dist
USER node
EXPOSE 1234
CMD ["node", "--enable-source-maps", "dist/index.js"]
