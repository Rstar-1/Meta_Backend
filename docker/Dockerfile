FROM node:22-alpine AS builder
WORKDIR /app

COPY package*.json tsconfig.json ./
RUN npm ci

COPY shared ./shared
COPY gateway ./gateway
COPY services ./services
COPY scripts ./scripts
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/scripts ./scripts
RUN mkdir -p logs env

EXPOSE 5000 8001 8002 8003 8004 8007 8009 8010 8011 8012 8013 8014 8015 8016 8017 8018 8019
CMD ["node", "dist/gateway/server.js"]
