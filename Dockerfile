FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat ffmpeg
ENV NPM_CONFIG_FETCH_RETRIES=5 \
    NPM_CONFIG_FETCH_RETRY_FACTOR=2 \
    NPM_CONFIG_FETCH_RETRY_MINTIMEOUT=1000 \
    NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=60000

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --include=optional && \
    npm install --no-save --legacy-peer-deps \
      @tailwindcss/oxide-linux-x64-musl lightningcss-linux-x64-musl \
      @img/sharp-linuxmusl-x64 @img/sharp-libvips-linuxmusl-x64

FROM base AS deps-prod
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --omit=dev --include=optional && \
    npm install --no-save --legacy-peer-deps \
      @tailwindcss/oxide-linux-x64-musl lightningcss-linux-x64-musl \
      @img/sharp-linuxmusl-x64 @img/sharp-libvips-linuxmusl-x64

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG NEXT_PUBLIC_SERVER_URL
ARG NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
ARG DATABASE_URI
ARG NEXT_DEPLOYMENT_ID
ENV DATABASE_URI=${DATABASE_URI:-postgresql://postgres:postgres@localhost:5432/sonsofmountains}
ENV NEXT_DEPLOYMENT_ID=$NEXT_DEPLOYMENT_ID
ENV PAYLOAD_SECRET=build-secret
ENV NEXT_PUBLIC_SERVER_URL=$NEXT_PUBLIC_SERVER_URL
ENV NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=$NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
RUN npm run build

FROM base AS migrator
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
# Strip the large ffmpeg binary — not needed for migrations
RUN rm -f node_modules/ffmpeg-static/ffmpeg node_modules/ffmpeg-static/ffmpeg.exe
RUN sed -i 's|import nextEnvImport from '"'"'@next/env'"'"';|import * as nextEnvImport from '"'"'@next/env'"'"';|; s|const { loadEnvConfig } = nextEnvImport;|const { loadEnvConfig } = nextEnvImport.default ?? nextEnvImport;|' \
    node_modules/payload/dist/bin/loadEnv.js
COPY package.json package-lock.json tsconfig.json next.config.ts ./
COPY src/payload ./src/payload
COPY src/lib ./src/lib
COPY src/migrations ./src/migrations
COPY scripts ./scripts
CMD ["npm", "run", "migrate"]

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN apk add --no-cache su-exec
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
# Redis is used by runtime route handlers but may be omitted by standalone
# tracing; copy it explicitly so production rate limiting is available.
COPY --from=deps-prod /app/node_modules/redis ./node_modules/redis
COPY --from=deps-prod /app/node_modules/@redis ./node_modules/@redis
COPY --from=deps-prod /app/node_modules/cluster-key-slot ./node_modules/cluster-key-slot
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV NODE_OPTIONS="--max-old-space-size=2048"

ENTRYPOINT ["docker-entrypoint.sh"]
