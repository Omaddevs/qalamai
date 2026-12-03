# QalamAI web app: Vite build served by nginx, which also forwards /api and /b/ to the API.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci
COPY . .
ARG VITE_SITE_URL=https://qalamai.uz
ENV VITE_SITE_URL=$VITE_SITE_URL
RUN npm run build

FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
# The previous builds' hashed files (update.sh copies them out of the running container): a tab opened
# before this deploy still finds the pieces it loads later, instead of reloading and losing its work.
COPY deploy/prev-assets/ /usr/share/nginx/html/assets/
COPY --from=build /app/dist /usr/share/nginx/html
