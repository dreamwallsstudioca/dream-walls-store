// Sandbox endpoints only. Secrets are supplied as Cloudflare Worker secrets.
const PAYPAL = 'https://api-m.sandbox.paypal.com';
const AUTHORIZE = 'https://apitest.authorize.net/xml/v1/request.api';

function required(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is not configured.`);
  return value;
}

async function jsonResponse(response) {
  const body = await response.text();
  let data;
  try { data = JSON.parse(body.replace(/^\uFEFF/, '')); } catch { throw new Error('The payment provider returned an invalid response.'); }
  if (!response.ok) throw new Error('The payment provider could not complete the request.');
  return data;
}

async function paypalToken(env, fetcher) {
  const id = required(env.PAYPAL_CLIENT_ID, 'PayPal sandbox client ID');
  const secret = required(env.PAYPAL_CLIENT_SECRET, 'PayPal sandbox client secret');
  const res = await fetcher(`${PAYPAL}/v1/oauth2/token`, {
    method: 'POST', headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials'
  });
  const data = await jsonResponse(res);
  return required(data.access_token, 'PayPal access token');
}

export async function createPayPalOrder(env, order, returnUrl, cancelUrl, fetcher = fetch) {
  const token = await paypalToken(env, fetcher);
  const response = await fetcher(`${PAYPAL}/v2/checkout/orders`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': `create-${order.id}` },
    body: JSON.stringify({ intent: 'CAPTURE', purchase_units: [{ reference_id: order.id, amount: { currency_code: 'USD', value: (order.totalCents / 100).toFixed(2) } }], payment_source: { paypal: { experience_context: { return_url: returnUrl, cancel_url: cancelUrl, user_action: 'PAY_NOW' } } } })
  });
  const data = await jsonResponse(response);
  const approval = data.links?.find(link => ['approve', 'payer-action'].includes(link.rel));
  let url;
  try { url = new URL(approval?.href); } catch { throw new Error('PayPal did not return an approval URL.'); }
  if (url.protocol !== 'https:' || !['www.sandbox.paypal.com', 'sandbox.paypal.com'].includes(url.hostname) || !/^[A-Za-z0-9-]{1,100}$/.test(data.id || '')) throw new Error('PayPal returned an invalid approval URL.');
  return { remoteId: data.id, approveUrl: url.href };
}

export async function capturePayPalOrder(env, remoteId, orderId, fetcher = fetch) {
  if (!/^[A-Za-z0-9-]{1,100}$/.test(remoteId) || !/^[A-Za-z0-9-]{1,100}$/.test(orderId)) throw new Error('Invalid payment reference.');
  const token = await paypalToken(env, fetcher);
  const response = await fetcher(`${PAYPAL}/v2/checkout/orders/${remoteId}/capture`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': `capture-${orderId}` }, body: '{}' });
  return jsonResponse(response);
}

async function authorizeRequest(env, operation, payload, fetcher) {
  const merchantAuthentication = { name: required(env.AUTHORIZE_LOGIN_ID, 'Authorize.Net sandbox login ID'), transactionKey: required(env.AUTHORIZE_TRANSACTION_KEY, 'Authorize.Net sandbox transaction key') };
  const response = await fetcher(AUTHORIZE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [operation]: { merchantAuthentication, ...payload } }) });
  const data = await jsonResponse(response);
  if (data?.messages?.resultCode !== 'Ok') throw new Error('Authorize.Net could not complete the request.');
  return data;
}

export async function createAuthorizePage(env, order, returnUrl, cancelUrl, fetcher = fetch) {
  const data = await authorizeRequest(env, 'getHostedPaymentPageRequest', {
    transactionRequest: { transactionType: 'authCaptureTransaction', amount: (order.totalCents / 100).toFixed(2), currencyCode: 'USD', order: { invoiceNumber: order.invoice }, customer: { email: order.email } },
    hostedPaymentSettings: { setting: [
      { settingName: 'hostedPaymentReturnOptions', settingValue: JSON.stringify({ showReceipt: true, url: returnUrl, urlText: 'Return to store', cancelUrl, cancelUrlText: 'Cancel' }) },
      { settingName: 'hostedPaymentPaymentOptions', settingValue: JSON.stringify({ showCreditCard: true, showBankAccount: false }) }
    ] }
  }, fetcher);
  return { token: required(data.token, 'Authorize.Net hosted form token'), formUrl: 'https://test.authorize.net/payment/payment' };
}

export async function getAuthorizeTransaction(env, transactionId, fetcher = fetch) {
  if (!/^[A-Za-z0-9-]{1,100}$/.test(transactionId)) throw new Error('Invalid payment reference.');
  const data = await authorizeRequest(env, 'getTransactionDetailsRequest', { transId: transactionId }, fetcher);
  if (!data.transaction) throw new Error('Authorize.Net did not return a transaction.');
  return data.transaction;
}
