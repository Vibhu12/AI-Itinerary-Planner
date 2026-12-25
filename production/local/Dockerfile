FROM node:22-bookworm-slim
WORKDIR /app
COPY dist ./dist
COPY production/bedrock/src/hybrid-planner.mjs ./production/bedrock/src/hybrid-planner.mjs
COPY production/local/*.mjs ./production/local/
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
CMD ["node","production/local/server.mjs"]
