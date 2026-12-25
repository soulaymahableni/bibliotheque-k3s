# --- Étape 1 : dépendances de production uniquement ---
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# --- Étape 2 : image finale, sans root ---
FROM node:24-alpine
ENV NODE_ENV=production PORT=3002
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
# UID numérique : requis par runAsNonRoot côté Kubernetes
USER 1000:1000
EXPOSE 3002
CMD ["node", "src/server.js"]
