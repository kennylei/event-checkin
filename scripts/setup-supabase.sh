#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/.env"

export PATH="$HOME/.local/node/bin:$PATH"

echo "Event Check-In — Supabase setup"
echo "================================"
echo

if [[ ! -f "$ENV_FILE" ]]; then
  cp "$ROOT/.env.example" "$ENV_FILE"
fi

if ! supabase projects list >/dev/null 2>&1; then
  echo "Step 1: Log in to Supabase"
  echo "Run: supabase login"
  echo "Complete the browser flow, then run this script again."
  echo
  echo "Or create an access token at:"
  echo "https://supabase.com/dashboard/account/tokens"
  echo "Then run: supabase login --token YOUR_TOKEN"
  exit 1
fi

echo "Logged in. Your Supabase projects:"
supabase projects list
echo

read -r -p "Enter project ref (the ID in your project URL): " PROJECT_REF
read -r -p "Database password (set when you created the project): " -s DB_PASSWORD
echo

cd "$ROOT"

if [[ ! -d "$ROOT/supabase/.temp" ]]; then
  supabase init >/dev/null 2>&1 || true
fi

supabase link --project-ref "$PROJECT_REF" --password "$DB_PASSWORD"

PROJECT_URL="https://${PROJECT_REF}.supabase.co"
ANON_KEY="$(supabase projects api-keys --project-ref "$PROJECT_REF" --output json | node -e "
  const data = JSON.parse(require('fs').readFileSync(0, 'utf8'));
  const anon = data.find((k) => k.name === 'anon');
  if (!anon) process.exit(1);
  process.stdout.write(anon.api_key);
")"

cat > "$ENV_FILE" <<EOF
VITE_SUPABASE_URL=${PROJECT_URL}
VITE_SUPABASE_ANON_KEY=${ANON_KEY}
VITE_EVENT_SLUG=default
EOF

echo
echo "Wrote $ENV_FILE"
echo "Applying database schema..."

supabase db push --file "$ROOT/supabase/schema.sql" 2>/dev/null || \
  psql "$(supabase db url)" -f "$ROOT/supabase/schema.sql" 2>/dev/null || {
    echo
    echo "Could not auto-apply schema. Paste this file in Supabase SQL Editor:"
    echo "$ROOT/supabase/schema.sql"
  }

echo
echo "Done. Start the app with:"
echo "  cd $ROOT && npm run dev"
