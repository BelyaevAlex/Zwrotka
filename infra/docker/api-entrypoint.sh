#!/bin/sh
# Entrypoint of the API image. The first argument (Docker CMD / Cloud Run args) picks the process:
#   read-api | write-api | migrate | all
set -eu

role="${1:-read-api}"
case "$role" in
  read-api | write-api | migrate | all) ;;
  *)
    echo "usage: <read-api|write-api|migrate|all>, got '$role'" >&2
    exit 64
    ;;
esac

cd /app/apps/api
# apps/api runs from TypeScript sources through tsx (its build step is type-check only).
exec node --import tsx "src/entrypoints/${role}.ts"
