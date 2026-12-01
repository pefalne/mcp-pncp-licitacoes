# Servidor MCP por stdio, sem dependências: só precisa do Node.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
USER node
ENTRYPOINT ["node", "src/index.js"]
