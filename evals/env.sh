# Runs a TypeScript file with the app's "@/..." imports and .env.local:
#   GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json sh evals/env.sh evals/run.ts --split=tuning
# Only the Gemini models need the Google key.
set -a; . ./.env.local; set +a
export JITI_ALIAS="{\"@\":\"$PWD/src\"}"
exec node_modules/.bin/jiti "$@"
