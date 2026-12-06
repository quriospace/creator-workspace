FROM mcr.microsoft.com/playwright:v1.56.1-noble

WORKDIR /app
COPY --chown=pwuser:pwuser platform/browser ./platform/browser

RUN npm init -y \
  && npm pkg set type=module \
  && npm install --no-audit --no-fund playwright@1.56.1 tsx@4.20.6 typescript@5.9.3 @types/node@22

ENV NODE_ENV=production \
  PORT=8788 \
  BROWSER_MAX_SESSIONS=3 \
  BROWSER_IDLE_TIMEOUT_MS=600000 \
  npm_config_cache=/tmp/npm-cache

USER pwuser

EXPOSE 8788

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8788/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npx", "tsx", "platform/browser/self-hosted/server.ts"]
