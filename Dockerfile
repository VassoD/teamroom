# teamroom room server. Rooms are JSON files under /data, so mount a
# persistent volume there and run a single instance.

FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:24-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    TEAMROOM_DATA_DIR=/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
# package.json holds a placeholder between releases. The server reports this
# version at GET /version, and clients warn their user when theirs is older,
# so build with the release, such as --build-arg TEAMROOM_VERSION=v0.2.0.
ARG TEAMROOM_VERSION=""
RUN if [ -n "$TEAMROOM_VERSION" ]; then \
      npm version "${TEAMROOM_VERSION#v}" --no-git-tag-version --allow-same-version; \
    fi
COPY --from=build /app/dist ./dist
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8787
CMD ["node", "dist/cli/index.js", "serve"]
