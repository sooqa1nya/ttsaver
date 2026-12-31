FROM node:26-bookworm AS build

WORKDIR /project
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:26-bookworm

ENV TZ="Europe/Moscow"

RUN apt-get update && \
    apt-get install -y --no-install-recommends ffmpeg && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /project
# Бот работает не от root. Ему нужно писать в temp и обновлять yt-dlp в node_modules
RUN chown node:node /project
USER node

COPY --chown=node:node package*.json ./
RUN npm ci --omit=dev
COPY --chown=node:node --from=build /project/dist ./dist

CMD ["node", "dist/index.js"]
