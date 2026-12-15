# Store Checkout

Single-product store with a credit-card checkout, built as a full-stack exercise:
a React + Redux SPA, a NestJS API structured with hexagonal architecture and
Railway Oriented Programming, DynamoDB persistence and a serverless AWS deployment.

> Work in progress. Sections below are filled in as each feature lands.

## Repository layout

| Folder      | What it holds                                                    |
| ----------- | ---------------------------------------------------------------- |
| `backend/`  | NestJS API (ports & adapters, use cases as ROP pipelines)       |
| `frontend/` | React 19 + Redux Toolkit SPA, mobile first                      |
| `infra/`    | AWS CDK app: DynamoDB, Lambda + API Gateway, S3 + CloudFront    |

## Business flow

1. **Product page**: products with description, price and units in stock.
2. **Card / delivery info**: "Pay with credit card" opens a modal that validates
   the card (VISA / MasterCard detection) and the delivery address.
3. **Summary**: a backdrop with product amount, base fee and delivery fee.
4. **Final status**: the API creates a `PENDING` transaction, charges the card
   with the payment provider, then records the result, assigns the delivery and
   updates stock.
5. **Product page** again, with the updated stock.

## Local development

```bash
pnpm install
cp backend/.env.example backend/.env   # sandbox keys go here, never committed
pnpm dev:api                            # http://localhost:3000/api
pnpm dev:web                            # http://localhost:5173
```
