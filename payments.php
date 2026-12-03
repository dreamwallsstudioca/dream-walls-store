<?php
declare(strict_types=1);
require_once __DIR__ . '/payments-lib.php';
if (!payment_session()) payment_error('Unable to start a payment session.', 503);
if ($_SERVER['REQUEST_METHOD'] !== 'POST') payment_error('Method not allowed.', 405);
if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) payment_error('JSON is required.', 415);
if (isset($_SERVER['HTTP_ORIGIN'])) {
    $origin = parse_url($_SERVER['HTTP_ORIGIN']);
    $authority = ($origin['host'] ?? '') . (isset($origin['port']) ? ':' . $origin['port'] : '');
    if (!in_array($origin['scheme'] ?? '', ['http', 'https'], true) || !hash_equals(strtolower($_SERVER['HTTP_HOST'] ?? ''), strtolower($authority))) payment_error('Origin not allowed.', 403);
}
if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 16384) payment_error('Request is too large.', 413);
$input = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($input) || !is_array($input['items'] ?? null) || !is_array($input['customer'] ?? null)) payment_error('Invalid request.');
$action = $_GET['action'] ?? '';
if (!in_array($action, ['paypal-create', 'authorize-create'], true)) payment_error('Unknown payment method.', 404);
try {
    // Check configuration before creating a pending order.
    if ($action === 'paypal-create' && (!payment_env('PAYPAL_CLIENT_ID') || !payment_env('PAYPAL_CLIENT_SECRET'))) throw new RuntimeException('PayPal sandbox credentials are not configured.');
    if ($action === 'authorize-create' && (!payment_env('AUTHORIZE_LOGIN_ID') || !payment_env('AUTHORIZE_TRANSACTION_KEY'))) throw new RuntimeException('Authorize.Net sandbox credentials are not configured.');
    payment_return_base();
    $pdo = db();
    $customer = validate_customer($input['customer']);
    $cart = validate_cart($pdo, $input['items']);
    if ($cart['total_cents'] <= 0) throw new InvalidArgumentException('The order total must be greater than zero.');
    $provider = $action === 'paypal-create' ? 'paypal' : 'authorize';
    $order = create_order($pdo, $customer, $cart, $provider);
    $id = $order['id'];
    $amount = number_format($cart['total_cents'] / 100, 2, '.', '');
    if ($provider === 'paypal') {
        $result = paypal_post('/v2/checkout/orders', [
            'intent' => 'CAPTURE',
            'purchase_units' => [['reference_id' => $id, 'amount' => ['currency_code' => 'USD', 'value' => $amount]]],
            'payment_source' => ['paypal' => ['experience_context' => [
                'return_url' => payment_url('paypal', $id, 'return'),
                'cancel_url' => payment_url('paypal', $id, 'cancel'),
                'user_action' => 'PAY_NOW'
            ]]]
        ], 'create-' . $id);
        $remoteId = (string)($result['id'] ?? '');
        if (!preg_match('/^[A-Za-z0-9-]{1,40}$/D', $remoteId)) throw new RuntimeException('PayPal did not return an order ID.');
        $approve = '';
        foreach (($result['links'] ?? []) as $link) {
            if (in_array($link['rel'] ?? '', ['approve', 'payer-action'], true)) {
                $url = $link['href'] ?? '';
                $parts = parse_url($url);
                if (($parts['scheme'] ?? '') === 'https' && in_array(strtolower($parts['host'] ?? ''), ['www.sandbox.paypal.com', 'sandbox.paypal.com'], true)) $approve = $url;
            }
        }
        if ($approve === '') throw new RuntimeException('PayPal did not return a sandbox approval link.');
        $stmt = $pdo->prepare('UPDATE orders SET provider_order_id = ? WHERE id = ?');
        $stmt->execute([$remoteId, $id]);
        $_SESSION['payment_attempts'][$id] = ['provider' => 'paypal', 'remote' => $remoteId, 'items' => $cart['items']];
        payment_json(['approveUrl' => $approve]);
    }
    // Authorize.Net accepts at most 20 characters for invoiceNumber.
    $invoice = substr($id, 0, 20);
    $result = authorize_request(['getHostedPaymentPageRequest' => [
        'transactionRequest' => [
            'transactionType' => 'authCaptureTransaction',
            'amount' => $amount,
            'currencyCode' => 'USD',
            'order' => ['invoiceNumber' => $invoice, 'description' => 'Dream Walls sandbox order'],
            'customer' => ['email' => $customer['email']]
        ],
        'hostedPaymentSettings' => ['setting' => [
            ['settingName' => 'hostedPaymentReturnOptions', 'settingValue' => json_encode(['showReceipt' => true, 'url' => payment_url('authorize', $id, 'return'), 'urlText' => 'Return to store', 'cancelUrl' => payment_url('authorize', $id, 'cancel'), 'cancelUrlText' => 'Cancel'])],
            ['settingName' => 'hostedPaymentPaymentOptions', 'settingValue' => json_encode(['showCreditCard' => true, 'showBankAccount' => false])]
        ]]
    ]]);
    $token = $result['token'] ?? '';
    if (!is_string($token) || $token === '') throw new RuntimeException('Authorize.Net did not return a payment form token.');
    $stmt = $pdo->prepare('UPDATE orders SET provider_order_id = ? WHERE id = ?');
    $stmt->execute([$invoice, $id]);
    $_SESSION['payment_attempts'][$id] = ['provider' => 'authorize', 'remote' => $invoice, 'items' => $cart['items']];
    payment_json(['token' => $token, 'formUrl' => 'https://test.authorize.net/payment/payment']);
} catch (InvalidArgumentException $error) {
    payment_error($error->getMessage());
} catch (Throwable $error) {
    error_log('Sandbox payment setup: ' . get_class($error));
    $safe = $error instanceof RuntimeException && !($error instanceof PDOException) ? $error->getMessage() : 'Unable to start sandbox payment. Please try again.';
    payment_error($safe, 503);
}
