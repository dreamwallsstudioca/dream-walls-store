// Verify provider responses server-side before an order can become paid.
export function cents(value) {
  const text = String(value ?? '');
  if (!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const amount = Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
  return Number.isSafeInteger(amount) ? amount : null;
}

export function verifyPayPalCapture(data, remoteOrderId, localOrderId, expectedCents) {
  const units = data?.purchase_units;
  const unit = Array.isArray(units) && units.length === 1 ? units[0] : null;
  const captures = unit?.payments?.captures;
  const capture = Array.isArray(captures) && captures.length === 1 ? captures[0] : null;
  if (data?.id !== remoteOrderId || data?.status !== 'COMPLETED' || unit?.reference_id !== localOrderId ||
      capture?.status !== 'COMPLETED' || capture?.amount?.currency_code !== 'USD' ||
      cents(capture?.amount?.value) !== expectedCents || !/^[A-Za-z0-9-]{1,100}$/.test(capture?.id || '')) {
    throw new Error('PayPal payment could not be verified.');
  }
  return capture.id;
}

export function verifyAuthorizeCapture(tx, transactionId, invoice, expectedCents) {
  if (!/^[A-Za-z0-9-]{1,100}$/.test(transactionId) || tx?.transId !== transactionId ||
      tx?.order?.invoiceNumber !== invoice || tx?.transactionType !== 'authCaptureTransaction' ||
      String(tx?.responseCode) !== '1' || !['capturedPendingSettlement', 'settledSuccessfully'].includes(tx?.transactionStatus) ||
      cents(tx?.authAmount) !== expectedCents || cents(tx?.settleAmount) !== expectedCents) {
    throw new Error('Authorize.Net payment could not be verified.');
  }
  return transactionId;
}
