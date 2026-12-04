FROM node:22.15.1-alpine

RUN apk add --no-cache ffmpeg git

WORKDIR /app

COPY package.json cases.json ./
COPY src ./src

ENV NODE_ENV=production

CMD ["node", "src/index.js"]
