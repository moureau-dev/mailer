# Build stage: the whole workspace with its build tooling, to produce the client
# and the landing. None of it reaches the final image.
FROM oven/bun:1-alpine AS build

WORKDIR /app

# Manifests and the lockfile first, so a change to the sources does not reinstall.
COPY package.json bun.lock ./
COPY packages/core/package.json packages/core/
COPY packages/server/package.json packages/server/
COPY packages/sdk-js/package.json packages/sdk-js/
COPY packages/client/package.json packages/client/
COPY packages/landing/package.json packages/landing/
RUN bun install --frozen-lockfile

COPY . .

# The dashboard (Tailwind css plus the React bundle) and the public pages rendered
# to static files.
RUN bun run ui

# Runtime stage: production dependencies of core and server, their sources, and
# the two built folders. The server runs from source, which the render worker
# needs in order to import templates.
FROM oven/bun:1-alpine

WORKDIR /app

# Every manifest is here so the lockfile still matches, but only what core and
# server need is installed: the client's and the landing's dependencies are
# already built into their dist/.
COPY package.json bun.lock ./
COPY packages/core/package.json packages/core/
COPY packages/server/package.json packages/server/
COPY packages/sdk-js/package.json packages/sdk-js/
COPY packages/client/package.json packages/client/
COPY packages/landing/package.json packages/landing/
RUN bun install --frozen-lockfile --production --filter '@mailer/core' --filter '@mailer/server'

# The JSX setting templates are compiled with, and the guide served at /llms.txt.
COPY tsconfig.json llms.txt ./
# The migrations travel with core's sources.
COPY packages/core/src packages/core/src
COPY packages/server/src packages/server/src
COPY --from=build /app/packages/client/dist packages/client/dist
COPY --from=build /app/packages/landing/dist packages/landing/dist

# COPY keeps the modes the files had where the image was built. A checkout made
# under a strict umask is readable by its owner only, and the server does not
# run as the owner here.
RUN chmod -R a+rX package.json bun.lock tsconfig.json llms.txt packages

# The database and the compiled templates are the only things written at run
# time, and the unprivileged user owns both.
RUN mkdir -p /data packages/core/.cache && chown -R bun:bun /data packages/core/.cache

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    DATABASE_PATH=/data/mailer.sqlite

VOLUME ["/data"]
EXPOSE 8787

USER bun

CMD ["bun", "run", "packages/server/src/index.ts", "serve"]
