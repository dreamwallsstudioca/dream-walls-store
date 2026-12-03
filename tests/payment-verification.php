<?php
declare(strict_types=1);
require __DIR__ . '/../payments-lib.php';
function reject(callable $fn, string $label): void {
    try { $fn(); } catch (RuntimeException $e) { return; }
    throw new Exception('Accepted invalid payment: ' . $label);
}
$paypal = ['id' => 'PAYPAL123', 'status' => 'COMPLETED', 'purchase_units' => [[
    'reference_id' => 'local-order', 'payments' => ['captures' => [[
        'id' => 'CAPTURE123', 'status' => 'COMPLETED', 'amount' => ['currency_code' => 'USD', 'value' => '89.00']
    ]]]
]]];
if (verify_paypal_capture($paypal, 'PAYPAL123', 'local-order', 8900) !== 'CAPTURE123') throw new Exception('Valid PayPal capture was rejected.');
$bad = $paypal; $bad['purchase_units'][0]['payments']['captures'][0]['amount']['value'] = '0.01';
reject(fn() => verify_paypal_capture($bad, 'PAYPAL123', 'local-order', 8900), 'PayPal wrong amount');
$bad = $paypal; $bad['purchase_units'][0]['payments']['captures'][0]['amount']['currency_code'] = 'EUR';
reject(fn() => verify_paypal_capture($bad, 'PAYPAL123', 'local-order', 8900), 'PayPal wrong currency');
$bad = $paypal; $bad['purchase_units'][0]['payments']['captures'][0]['status'] = 'PENDING';
reject(fn() => verify_paypal_capture($bad, 'PAYPAL123', 'local-order', 8900), 'PayPal pending');
$authorize = ['transId' => '123456', 'order' => ['invoiceNumber' => 'INV1'], 'transactionType' => 'authCaptureTransaction',
    'responseCode' => 1, 'transactionStatus' => 'capturedPendingSettlement', 'authAmount' => '89.00', 'settleAmount' => '89.00'];
if (verify_authorize_capture($authorize, '123456', 'INV1', 8900) !== '123456') throw new Exception('Valid Authorize.Net capture was rejected.');
$bad = $authorize; $bad['transactionStatus'] = 'authorizedPendingCapture';
reject(fn() => verify_authorize_capture($bad, '123456', 'INV1', 8900), 'Authorize authorization only');
$bad = $authorize; $bad['order']['invoiceNumber'] = 'OTHER';
reject(fn() => verify_authorize_capture($bad, '123456', 'INV1', 8900), 'Authorize wrong invoice');
$bad = $authorize; $bad['settleAmount'] = '1.00';
reject(fn() => verify_authorize_capture($bad, '123456', 'INV1', 8900), 'Authorize partial capture');
echo "Payment verification tests passed.\n";
