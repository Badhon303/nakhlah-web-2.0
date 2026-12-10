# =========================
# Base image
# =========================
FROM node:22.17.0-alpine AS base

RUN apk add --no-cache libc6-compat

# =========================
# Dependencies
# =========================
FROM base AS deps

WORKDIR /app

COPY package.json yarn.lock* package-lock.json* pnpm-lock.yaml* ./

RUN \
  if [ -f yarn.lock ]; then yarn --frozen-lockfile; \
  elif [ -f package-lock.json ]; then npm ci; \
  elif [ -f pnpm-lock.yaml ]; then \
    corepack enable pnpm && \
    corepack prepare pnpm@10.5.2 --activate && \
    pnpm i --frozen-lockfile; \
  else echo "Lockfile not found." && exit 1; \
  fi

# =========================
# Builder
# =========================
FROM base AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN \
  if [ -f yarn.lock ]; then yarn build; \
  elif [ -f package-lock.json ]; then npm run build; \
  elif [ -f pnpm-lock.yaml ]; then \
    corepack enable pnpm && \
    corepack prepare pnpm@10.5.2 --activate && \
    pnpm build; \
  else echo "Lockfile not found." && exit 1; \
  fi

# =========================
# Runner
# =========================
FROM base AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
# Tell Next.js / Payload where to find the sharp binary
ENV NEXT_SHARP_PATH=/app/node_modules/sharp

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copy standalone build
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./

# Copy static files and public assets
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Install sharp with its native binaries for the Alpine target platform
RUN npm install --os=linux --cpu=x64 sharp@0.34.2

# Create writable media directory and fix all permissions
RUN mkdir -p /app/media \
    && chown -R nextjs:nodejs /app/media /app/.next /app/node_modules \
    && chmod -R 755 /app/media /app/.next

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]