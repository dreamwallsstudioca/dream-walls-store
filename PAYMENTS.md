# Sandbox payment setup

Both providers are configured for sandbox endpoints only. This is a course project; it is not configured to process real payments. Product prices and totals are read on the server from MySQL before an order is sent to the provider. Card data is entered on the providers' hosted pages, not this application.

## Requirements

- PHP 8.1 or newer with cURL, PDO MySQL and mbstring enabled, plus the configured project database.
- A PayPal developer app with **sandbox** client ID and secret, a sandbox business account, and a sandbox personal buyer account.
- An Authorize.Net **sandbox** account with API Login ID and Transaction Key.

Keep credentials secret. Set them in the terminal environment before starting PHP; do not commit them, put them in the source files, or send them over chat. For example, in PowerShell set the following variables to your own sandbox values in the same window that runs PHP:

```powershell
$env:PAYPAL_CLIENT_ID = '<sandbox client ID>'
$env:PAYPAL_CLIENT_SECRET = '<sandbox client secret>'
$env:AUTHORIZE_LOGIN_ID = '<sandbox API login ID>'
$env:AUTHORIZE_TRANSACTION_KEY = '<sandbox transaction key>'
```

Open the site at the local PHP server address. If PHP is hosted at `http://localhost:8000`, the payment return URL is inferred from that address. Use the exact same host and port when starting checkout and when returning so the browser session is preserved. For an HTTPS tunnel or non-local deployment, set `PAYMENT_RETURN_URL` to the full HTTPS URL of `payment-return.php` on the **same origin** used to start checkout. An HTTPS tunnel, if used, must be configured independently; this project does not create one.

## PayPal

Select PayPal in checkout. The server creates a PayPal Orders v2 sandbox order, redirects the customer to PayPal for approval, and captures it on the server after the customer returns. It records `paid` only after checking the provider's completed capture, order reference, amount, and USD currency. If capture status is ambiguous, the site keeps the cart; check the PayPal sandbox dashboard before trying again.

## Authorize.Net

Select Authorize.Net in checkout. The server gets a token for the **Accept Hosted** sandbox form; the customer enters test card details directly on Authorize.Net. After payment, copy the transaction ID from the provider's sandbox receipt, click Return to store, and enter the ID on the verification screen. The server queries Authorize.Net and checks the invoice, approved captured status, and full amount before recording `paid`. Returning alone is not proof of payment. If settlement amount is not yet available or the payment is under review, verification leaves the order pending and the cart intact.

Both return flows require the same browser session used to start checkout. This demo has no webhooks or automatic reconciliation if the browser is closed or the session expires, so a transaction can remain pending after the provider has accepted it. Check the provider's sandbox dashboard and reconcile manually. The cart is cleared only once after verified payment and only if it still matches the paid items.

## Testing

1. Start MySQL and the PHP server with sandbox credentials in its environment.
2. Add products to the cart, enter checkout details, choose a provider, and complete its test flow using **only that provider's sandbox accounts or test cards**.
3. Check the `orders` table: successful verified payments have `status = paid` and a provider transaction ID. Declined, cancelled, unverified, and network-interrupted attempts are not marked paid.
4. To verify local validation without credentials, run `php tests/payment-verification.php`. It uses fixtures, not the live sandbox.

If credentials are absent, the payment buttons show a configuration error and leave the cart intact. Provider credentials are required for end-to-end testing; neither successful payment nor the hosted checkout has been verified merely by the fixture test.

Provider references: [PayPal Orders v2](https://developer.paypal.com/api/orders/v2/), [PayPal sandbox](https://developer.paypal.com/tools/sandbox/), [Authorize.Net Accept Hosted](https://developer.authorize.net/api/reference/features/accept-hosted.html), and [Authorize.Net testing](https://developer.authorize.net/hello_world/testing_guide.html).
