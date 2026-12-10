# Global commerce operations (independent of testnet accounts)

The commerce lab at /commerce-lab/ handles operator-entered estimates and private
order reconciliation in the browser. It never uploads input records, stores them,
changes a contract, accepts a deposit, or represents calculated estimates as
earned profit. Incomplete order evidence is excluded, not treated as zero.

## Read-only catalog
The separate catalog service binds to loopback port 18766. Only /api/marketplace
and /api/catalog-health are routed to it. It is not an order-placement or
financial service. Catalog access is off until the operator explicitly enables
GLOBAL_PUBLIC_CATALOG=1 and configures the appropriate authorized retailer API
credentials. The existing provider adapters are retained, and real provider
responses must be tested before calling them connected. See server/marketplace.mjs
for the variable names. Do not paste credentials into chat or public files.

## Private operator commands
From the installed /opt/global-commerce-tools directory, use the installed
Node runtime and scripts/commerce-ops.mjs. Use root-only configuration and a
restricted account for routine operations. Commands:
- quotes INPUT.json: compare offers for the same product and currency.
- orders INPUT.json: reconcile matched payment/cost records by currency.
- seller-orders: read a bounded seven-day eBay seller order report, if authorized.
  Only selected order/payment/fulfillment fields are returned. This is not a
  fulfillment writer or an automated purchasing integration.
- seller-summary: private seller totals if authorized. It does not publish them.
- ai PUBLIC_PRODUCT.json --send-public-product-data: explicitly send productName,
  publicDescription and publicCategory to the OpenAI Responses API using
  OPENAI_API_KEY and GLOBAL_COMMERCE_AI_MODEL. Do not include personal data or
  secrets. Output is diligence questions and risk checks, not verified market
  data or accounting. API usage can incur charges. The operator must authorize
  the provider and choose a supported model. store:false is requested; provider
  data-handling policies still apply.
- telegram-health --send-private-alert: optional one-shot private health alert.
  Configure GLOBAL_OPS_TELEGRAM_TOKEN and GLOBAL_OPS_TELEGRAM_CHAT_ID through a
  protected local environment. The intended destination must have opted in.
  No unsolicited messages, promotional broadcasts, or automated trading.

The repository does not contain real seller, AI or Telegram credentials. Order
placement, supplier agreements, inventory verification, final tracking and
authenticated seller-specific admin UI are not implemented. They require the
operator's accounts, authorized permissions and end-to-end testing.

## Backup scope
The local root-only daily backup timer covers static site files, installed API and
commerce tool source, and named service/Nginx configuration. It does not include
wallet keys, credential environment files, private operator reports, or external
provider data. It is not an off-site encrypted backup. Keep a separate encrypted,
access-controlled backup of the required private records, and conduct a restore
test. Do not run duplicate backup timers.
