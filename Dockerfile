# The bot, run from source with tsx as in development. Debian, not Alpine: the picture renderer ships glibc builds.
FROM node:24-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY . .

ENV NODE_ENV=production
RUN mkdir -p data && chown node:node data
USER node

CMD ["node_modules/.bin/tsx", "src/main.ts"]
