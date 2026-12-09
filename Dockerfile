FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package*.json prisma.config.ts tsconfig.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund
COPY tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM build AS migrate
USER node
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

FROM build AS dependencies
RUN npm prune --omit=dev --ignore-scripts

FROM base AS app
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json schema.graphql ./
USER node
RUN node --input-type=module -e "await import('./dist/app.module.js')"
EXPOSE 3000
CMD ["node", "dist/main.js"]
