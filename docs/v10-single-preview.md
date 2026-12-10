# V10 single-release recovery preview

The main domain serves V10 only; the old V10 path redirects to the main dashboard. V7 remains historical read-only evidence and is not deleted or migrated. The independent 24-hour preview access service confirms a BNB Testnet wallet message, stores a UTC expiry and cannot call a contract or affect earnings. Its state is not read by the keeper. It is not the original earnings activation: no financial writes, registration, keeper or withdrawals are enabled. A private systemd StateDirectory persists the preview status. All other API writes remain disabled.
