FROM node:22-alpine

WORKDIR /app

# Copy only pure TypeScript runtime modules required by the zero-dependency server
COPY src/types ./src/types
COPY src/utils ./src/utils
COPY server/src ./server/src

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4040
ENV DB_PATH=/data/athar-seal.sqlite

RUN mkdir -p /data && chown -R node:node /app /data
USER node

EXPOSE 4040

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1

CMD ["node", "--experimental-strip-types", "server/src/index.ts"]
