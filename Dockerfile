FROM node:24-alpine AS tools
WORKDIR /app
RUN corepack enable && apk add --no-cache ffmpeg libheif-tools libheif-libde265
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN apk add --no-cache --virtual .codec-test libheif-x265 && pnpm test:codecs && apk del .codec-test
ENV NEXT_TELEMETRY_DISABLED=1
CMD ["pnpm", "db:migrate"]

FROM tools AS build
RUN pnpm build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs && mkdir -p /app/data/media && chown -R nextjs:nodejs /app/data
COPY --from=build /app/public ./public
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
