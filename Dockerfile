FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY public ./public
COPY scripts ./scripts
ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/data/hrsm.db \
    NODE_NO_WARNINGS=1
VOLUME ["/data"]
EXPOSE 3000
USER node
CMD ["node", "server/index.js"]
