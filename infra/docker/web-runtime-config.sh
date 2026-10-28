#!/bin/sh
# Runs from the nginx image's /docker-entrypoint.d before nginx starts.
#
# The web bundle reads window.__BOTTLEMAP_CONFIG__ instead of a build-time constant, so one
# image works in every environment. An empty API_BASE_URL means "the origin this page came
# from", which nginx proxies to the API (see apps/web/nginx.conf).
set -eu

printf 'window.__BOTTLEMAP_CONFIG__ = { apiBaseUrl: "%s" };\n' \
  "${API_BASE_URL:-}" > /usr/share/nginx/html/runtime-config.js
