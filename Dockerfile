# Builds the pages and keeps only the bundle: an image with /dist and nothing else. The server's image copies it
# with COPY --from=ghcr.io/getstreamiso/streamiso-web:<tag> /dist ./static
FROM node:22-alpine AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM scratch
COPY --from=build /web/dist /dist
