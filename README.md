# Store Checkout

A small store that sells products paid with a credit card through a payment
provider's sandbox. It is a full-stack exercise: a React + Redux SPA, a NestJS
API built with hexagonal architecture and Railway Oriented Programming,
DynamoDB, and a serverless AWS deployment described as code.

| | |
| --- | --- |
| **Live app** | https://d3a40g5w9l5j6d.cloudfront.net |
| **Swagger UI** | https://d3a40g5w9l5j6d.cloudfront.net/api/docs · [`docs/openapi.json`](docs/openapi.json) (import it into Postman) |
| **Tests** | Backend 114 tests, 98.9 % statements · Frontend 83 tests, 99.8 % statements |

## Contents

1. [Business flow](#business-flow)
2. [Architecture](#architecture)
3. [API](#api)
4. [Data model](#data-model)
5. [Security](#security)
6. [Resilience](#resilience)
7. [Tests and coverage](#tests-and-coverage)
8. [Running locally](#running-locally)
9. [Deployment](#deployment)
10. [Decisions and trade-offs](#decisions-and-trade-offs)

## Business flow

The app follows five screens:

```
1. Product page → 2. Card / delivery info → 3. Summary → 4. Final status → 5. Product page
```

1. **Product page.** Each product shows its description, price and units in
   stock. The customer picks a quantity and taps **Pay with credit card**.
2. **Card and delivery modal.** It has a live card preview that detects VISA
   or Mastercard from the number, and checks the number (Luhn), expiry, CVC,
   contact and delivery data. The card is tokenized **in the browser**,
   directly with the provider's public key.
3. **Summary** in a [Material backdrop](https://m2.material.io/components/backdrop).
   It shows the product amount, the base fee and the delivery fee, and asks
   the customer to accept the provider's terms before paying.
4. **Payment.** The API creates a `PENDING` transaction and returns its number
   (`TX-YYYYMMDD-XXXXXXXX`). It then charges the card token with the provider.
   When the provider settles the payment, the API records the result, assigns
   or cancels the delivery, and takes the units from stock.
5. **Final status.** The screen shows the result and keeps polling while the
   payment is `PENDING`. **Back to the store** reloads the products with the
   updated stock.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    SPA[React SPA<br/>Redux Toolkit]
  end
  subgraph AWS
    CF[CloudFront<br/>HTTPS + security headers]
    S3[(S3 bucket<br/>private, OAC)]
    APIGW[API Gateway<br/>HTTP API, throttled]
    L[Lambda<br/>NestJS]
    DDB[(DynamoDB<br/>4 tables)]
    SSM[(SSM Parameter Store<br/>SecureString)]
  end
  P[Payment provider<br/>sandbox]

  SPA -- "/*" --> CF --> S3
  SPA -- "/api/*" --> CF --> APIGW --> L --> DDB
  L -- keys at cold start --> SSM
  SPA -- "card → token (public key)" --> P
  L -- "charge token (private key + integrity signature)" --> P
```

CloudFront serves the SPA and proxies `/api/*`, so the browser talks to a
single HTTPS origin: no CORS and one set of security headers.

### Backend: hexagonal architecture (ports and adapters)

```
backend/src
├── shared/result.ts                 Result / ResultAsync: the ROP railway
├── domain/                          Entities and pure business rules (no framework)
│   ├── product.ts  customer.ts  delivery.ts  transaction.ts  errors.ts
├── application/
│   ├── ports/                       Interfaces the domain needs
│   │   ├── repositories.ts          Product, Customer, Transaction, Delivery
│   │   ├── payment-gateway.ts       Payment provider
│   │   └── system.ts                Clock, id generator, fee settings
│   └── use-cases/                   One class per use case, each a ROP pipeline
│       ├── create-transaction.ts    pay-transaction.ts   sync-transaction.ts
│       ├── finalize-transaction.ts  handle-payment-event.ts  …
└── infrastructure/                  Adapters: the only code that knows about frameworks
    ├── http/                        NestJS controllers, DTOs, presenters, error mapping
    ├── persistence/dynamodb/        DynamoDB repositories (conditional writes)
    ├── persistence/memory/          In-memory repositories (tests and local runs)
    ├── payment/                     Provider REST adapter (tokens, signatures, events)
    ├── config/                      Environment and SSM loading
    ├── adapters.ts                  The one place that plugs adapters into ports
    └── app.module.ts  bootstrap.ts  Wiring and HTTP hardening
```

Controllers hold no business logic. They validate the input, call a use case
and map its `Result` to an HTTP response. Use cases only depend on ports, so
the same pipeline runs against DynamoDB in AWS and against in-memory adapters
in the tests and in `PERSISTENCE=memory` mode.

### Railway Oriented Programming

Every use case is a chain of steps on two tracks. A step either passes a value
forward on the success track, or switches to the failure track. Once on the
failure track, the remaining steps are skipped:

```ts
// application/use-cases/create-transaction.ts (simplified)
return ResultAsync.of(validateQuantity(input.quantity))
  .andThen(() => attempt(this.products.findById(input.productId)))  // I/O errors → INFRASTRUCTURE
  .andThen(required('Product', input.productId))                    // null → NOT_FOUND
  .andThen((product) => ensureStock(product, input.quantity))       // → OUT_OF_STOCK
  .andThen((product) => attempt(this.customers.upsertByEmail(input.customer)) /* … */)
  .andThen(/* build the PENDING transaction and the delivery, then persist them */);
```

Errors are values (`AppError`: `VALIDATION`, `NOT_FOUND`, `OUT_OF_STOCK`,
`INVALID_STATE`, `PAYMENT_GATEWAY`, `UNAUTHORIZED`, `INFRASTRUCTURE`). Only
the HTTP edge (`unwrap`) turns them into status codes (400, 404, 409, 409,
502, 401 and 500). Nothing in the domain or application layer throws.

### Frontend

```
frontend/src
├── domain/        Card rules (brand, Luhn, expiry), form validation, money, types
├── api/           Adapters: our API client and the provider's card tokenization
├── store/         Redux Toolkit: products and checkout slices, thunks, persistence
├── components/    ProductPage, CheckoutModal, CardPreview, SummaryBackdrop, StatusScreen
└── styles/        Design tokens and shared styles (flexbox and grid, no CSS framework)
```

The checkout is a state machine in Redux (`PRODUCT → DETAILS → SUMMARY →
STATUS`). Components dispatch actions and thunks, and state only flows back
through selectors (Flux).

## API

Base path `/api`. The full contract is in Swagger (`/api/docs`) and in
[`docs/openapi.json`](docs/openapi.json).

| Method | Path | Purpose | Main responses |
| --- | --- | --- | --- |
| GET | `/products` | Products with price and stock | 200 |
| GET | `/products/:id` | One product (fresh stock) | 200, 404 |
| GET | `/checkout/config` | Base fee, delivery fee, provider acceptance tokens | 200, 502 |
| POST | `/transactions` | Creates a `PENDING` transaction and its delivery; computes amounts on the server | 201, 400, 404, 409 `OUT_OF_STOCK` |
| POST | `/transactions/:id/payments` | Charges the card token for that transaction (5 req/min per IP) | 200, 400, 404, 409 `INVALID_STATE`, 502 |
| GET | `/transactions/:id` | Current status; while `PENDING`, refreshes it with the provider first | 200, 400, 404 |
| GET | `/customers/:id` | Customer, with email and phone masked | 200, 404 |
| GET | `/deliveries/:id` | Delivery status: `PENDING`, `ASSIGNED`, `BACKORDER`, `CANCELLED` | 200, 400, 404 |
| POST | `/webhooks/payments` | Provider events, authenticated by their SHA-256 checksum | 200, 401, 404 |
| GET | `/health` | Liveness | 200 |

Example:

```http
POST /api/transactions
{
  "productId": "prd-aurora-headphones",
  "quantity": 1,
  "customer": { "email": "ana@example.com", "fullName": "Ana Gómez", "phoneNumber": "3001234567" },
  "delivery": { "recipientName": "Ana Gómez", "phoneNumber": "3001234567",
                "addressLine": "Calle 10 # 43-12", "city": "Medellín", "region": "Antioquia" }
}

201 Created
{ "id": "40a9…", "reference": "TX-20261215-B6E555EE", "status": "PENDING",
  "amounts": { "productInCents": 34990000, "baseFeeInCents": 250000,
               "deliveryFeeInCents": 1000000, "totalInCents": 36240000 }, … }
```

Validations that reflect real situations:

- Prices and fees always come from the server. The client sends a product id
  and a quantity, never an amount.
- The stock is checked when the transaction is created. It is taken atomically
  when the payment is approved, so two buyers can never oversell it.
- A transaction can be charged only once (`INVALID_STATE` otherwise), and only
  while `PENDING`.
- Unknown body fields are rejected. Strings are trimmed, and empty optional
  fields count as missing.
- The card token must look like a token (`tok_…`), so a raw card number sent
  by mistake is rejected.

## Data model

DynamoDB, on-demand capacity, point-in-time recovery enabled. Money is stored
as integers in cents (COP).

```mermaid
erDiagram
  PRODUCTS ||--o{ TRANSACTIONS : "is bought in"
  CUSTOMERS ||--o{ TRANSACTIONS : places
  TRANSACTIONS ||--|| DELIVERIES : "is shipped by"

  PRODUCTS {
    string id PK
    string name
    string description
    number priceInCents
    string currency
    number stock
    string imageUrl
  }
  CUSTOMERS {
    string id PK "cus_ + sha256(email)"
    string email
    string fullName
    string phoneNumber
    string createdAt
    string updatedAt
  }
  TRANSACTIONS {
    string id PK "uuid"
    string reference "GSI reference-index"
    string productId
    string customerId
    string deliveryId
    number quantity
    map amounts "product, baseFee, deliveryFee, total"
    string status "PENDING | APPROVED | DECLINED | VOIDED | ERROR"
    string statusMessage
    string gatewayTransactionId
    map paymentMethod "brand, lastFour, installments"
    string createdAt
    string finalizedAt
  }
  DELIVERIES {
    string id PK
    string transactionId
    string customerId
    string productId
    number quantity
    map address
    string status "PENDING | ASSIGNED | BACKORDER | CANCELLED"
  }
```

| Table | Key | Index | Notes |
| --- | --- | --- | --- |
| `store-checkout-products` | `id` | | Seeded by the deployment (custom resource). No create endpoint. |
| `store-checkout-customers` | `id` | | The id derives from the email, so an upsert is one idempotent write. |
| `store-checkout-transactions` | `id` | `reference-index` (keys only) | Webhooks find transactions by reference. |
| `store-checkout-deliveries` | `id` | | One per transaction. |

Two conditional writes keep the data consistent without transactions:

- `stock = stock - :q` only `IF stock >= :q`.
- A transaction goes to a final status only `IF status = PENDING`, so the stock
  and delivery side effects run exactly once, even if the pay call, a poll and
  a webhook all report the same result.

## Security

Aligned with the OWASP Top 10 and the OWASP API Security Top 10:

- **The card never touches our backend.** The browser sends it to the provider
  with the *public* key and keeps a token. The card number and CVC live only
  in the form's local React state. They are never in Redux, never in
  localStorage and never in a request to our API.
- **Secrets stay server-side.** The private key and the integrity and events
  secrets are stored in SSM Parameter Store as `SecureString`s. The Lambda
  loads them at cold start, so they never appear in the Lambda configuration
  or in the CloudFormation template. Nothing secret is in the repository
  (`.env` is git-ignored; see `.env.example`).
- **Integrity signature** on every charge, and **checksum verification**
  (constant-time comparison) on every webhook.
- **HTTPS only.** CloudFront redirects HTTP. HSTS lasts one year, with preload.
- **Security headers**: CSP (`default-src 'self'`, `connect-src` limited to the
  API and the provider), `X-Frame-Options: DENY`, `X-Content-Type-Options`,
  `Referrer-Policy`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`.
  Helmet adds them on the API too, and `X-Powered-By` is disabled.
- **Input validation** with whitelisting (`forbidNonWhitelisted`). Ids are
  validated as UUIDs, and every field has length limits.
- **Rate limiting.** API Gateway throttles the stage (50 rps, burst 100). The
  API limits each IP to 120 requests/min, and the pay endpoint to 5/min.
- **No data leaks.** Customer email and phone are masked in responses.
  Infrastructure errors are logged, and the client only sees a generic message.
- **Least privilege.** The Lambda role can only use its four tables and its own
  SSM path. The S3 bucket is private and reachable only through CloudFront
  (Origin Access Control).

## Resilience

- **Refresh-proof checkout.** The checkout progress (step, product, quantity,
  contact and delivery data, card *token* and transaction) is persisted to
  localStorage on every change, and validated when it is read back.
- **No duplicate orders.** The created transaction is stored *before* the card
  is charged. If the page reloads mid-payment, the app re-reads that same
  transaction instead of creating a new one. If the transaction was never
  charged, the status screen offers **Complete payment**.
- **Slow payments.** In the sandbox, a payment can stay `PENDING` for minutes.
  The status screen polls every 3 s for 2 minutes, then offers **Check again**.
  Every `GET /transactions/:id` asks the provider for news, so the result
  arrives even without webhooks.
- **Ambiguous provider failures.** If the provider refuses a request (4xx),
  nothing was charged: the transaction becomes `ERROR`. If it times out or
  returns 5xx, the transaction stays `PENDING` and the customer can retry. A
  charge that may have happened is never marked as failed.

## Tests and coverage

Unit tests with **Jest** in both apps, as required.

```bash
pnpm --filter backend test:cov
pnpm --filter frontend test:cov
pnpm --filter infra test
```

| Suite | Tests | Statements | Branches | Functions | Lines |
| --- | ---: | ---: | ---: | ---: | ---: |
| Backend | 114 | 98.85 % | 96.12 % | 100 % | 98.67 % |
| Frontend | 83 | 99.81 % | 95.29 % | 100 % | 100 % |
| Infra (CDK assertions) | 4 | n/a | n/a | n/a | n/a |

Both Jest configs enforce an 80 % threshold, so the build fails below it.

- **Backend**: domain rules, every use case path (success and each failure),
  the provider adapter (signature, error mapping, webhook checksum), the
  DynamoDB adapters (condition expressions), config loading, and HTTP e2e
  tests with Supertest that cover the whole flow, validation, status codes and
  security headers.
- **Frontend**: card and form rules, the API adapters, Redux slices and thunks
  (including resume and the no-duplicate guarantee), and component tests with
  Testing Library for every screen, including polling with fake timers.

## Running locally

Requirements: Node 22+ and pnpm.

```bash
pnpm install
cp backend/.env.example backend/.env       # fill in the sandbox keys
cp frontend/.env.example frontend/.env     # API URL + provider public key

pnpm dev:api     # http://localhost:3000/api   (Swagger: /api/docs)
pnpm dev:web     # http://localhost:5173
```

`PERSISTENCE=memory` runs the API without a database. To use DynamoDB Local:

```bash
docker compose up -d                         # DynamoDB Local on :8000
pnpm --filter backend build && pnpm --filter backend seed
PERSISTENCE=dynamodb pnpm dev:api
```

Sandbox test cards: `4242 4242 4242 4242` is approved and
`4111 1111 1111 1111` is declined. Use any future expiry and any CVC.

## Deployment

Everything is in `infra/` (AWS CDK, TypeScript): the DynamoDB tables with the
product seed, the Lambda function, the HTTP API, the S3 bucket and CloudFront
with the security headers.

```bash
AWS_PROFILE=<profile> pnpm --filter infra deploy
```

The script stores the provider keys in SSM, bundles the API (tsc → esbuild),
builds the SPA with `VITE_API_URL=/api`, then runs `cdk deploy`. The outputs
include the site URL and the Swagger URL.

The live app runs in **us-east-2 (Ohio)**: one CloudFront distribution serves
the SPA from a private S3 bucket (Origin Access Control) and routes `/api/*` to
the HTTP API, so the browser talks to a single HTTPS origin with no CORS.

## Decisions and trade-offs

- **Stock is taken on approval, as the brief asks.** If the last unit sells
  while another payment is processing, the second delivery is marked
  `BACKORDER` instead of overselling. A real store would then refund the
  payment or reserve stock when the order is created.
- **Card token in localStorage.** It lets the summary survive a refresh. The
  token is useless without the merchant's private key, it expires quickly,
  and it is cleared when the checkout ends.
- **Webhooks are implemented and verified, but polling is the primary path.**
  The shared sandbox merchant's events URL must not be modified, so the API
  never depends on receiving events.
- **Separate DynamoDB tables instead of a single-table design.** The access
  patterns are simple key lookups, and separate tables keep the data model
  easy to read and to evolve.

## Use of AI

The project was built with an AI coding assistant (Claude Code) in the
terminal. It was used for scaffolding, writing tests, reviewing edge cases and
checking the integration against the sandbox. Every design decision above was
reviewed and verified by running the flow end to end.
