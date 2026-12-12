FROM node:26-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --legacy-peer-deps
COPY . .
RUN npm run build

FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package*.json ./
RUN npm ci --omit=dev --legacy-peer-deps
COPY --from=builder /app/agent ./agent
COPY --from=builder /app/.eve ./.eve
EXPOSE 3000
CMD ["npm", "start"]

