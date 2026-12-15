#!/usr/bin/env bash
# Builds and deploys the whole app to AWS.
#   AWS_PROFILE=... bash infra/scripts/deploy.sh
# Reads the payment provider values from backend/.env (never committed).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PREFIX="store-checkout"
# This account may only create regional resources in us-east-2 (organization SCP).
REGION="${AWS_REGION:-$(aws configure get region 2>/dev/null || true)}"
REGION="${REGION:-us-east-2}"
export AWS_REGION="$REGION" CDK_DEFAULT_REGION="$REGION"
echo "› Region: $REGION"
ENV_FILE="$ROOT/backend/.env"

[ -f "$ENV_FILE" ] || { echo "missing $ENV_FILE (copy backend/.env.example)"; exit 1; }
value() { grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2-; }

export PAYMENT_API_URL="$(value PAYMENT_API_URL)"
PUBLIC_KEY="$(value PAYMENT_PUBLIC_KEY)"

echo "› Storing provider secrets in SSM Parameter Store (SecureString)"
for name in PAYMENT_API_URL PAYMENT_PUBLIC_KEY PAYMENT_PRIVATE_KEY PAYMENT_INTEGRITY_SECRET PAYMENT_EVENTS_SECRET; do
  aws ssm put-parameter --region "$REGION" --name "/$PREFIX/$name" --type SecureString \
    --value "$(value "$name")" --overwrite >/dev/null
done

echo "› Building the API bundle"
pnpm --dir "$ROOT/backend" bundle

echo "› Building the SPA (same-origin API behind CloudFront)"
VITE_API_URL=/api VITE_PAYMENT_API_URL="$PAYMENT_API_URL" VITE_PAYMENT_PUBLIC_KEY="$PUBLIC_KEY" \
  pnpm --dir "$ROOT/frontend" build

echo "› Deploying with CDK"
cd "$ROOT/infra"
npx cdk bootstrap "aws://$(aws sts get-caller-identity --query Account --output text)/$REGION" >/dev/null
npx cdk deploy --require-approval never --outputs-file cdk-outputs.json
