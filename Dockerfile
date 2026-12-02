ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev

FROM dependencies AS migrate
ENV NODE_ENV=production
COPY --chown=node:node .sequelizerc ./
COPY --chown=node:node config ./config
COPY --chown=node:node migrations ./migrations
USER node
CMD ["npm", "run", "db:migrate"]

FROM dependencies AS production-dependencies
RUN npm prune --omit=dev

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node . .
USER node
EXPOSE 3000 3001
CMD ["node", "server.js"]
