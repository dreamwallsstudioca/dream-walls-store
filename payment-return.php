<?php
declare(strict_types=1);
require_once __DIR__ . '/payments-lib.php';
if (!payment_session()) { http_response_code(503); exit('Unable to resume the payment session. Your cart has not been cleared.'); }
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$provider = (string)($_GET['provider'] ?? '');
$id = (string)($_GET['order'] ?? '');
$result = (string)($_GET['result'] ?? '');
$title = 'Sandbox payment';
$message = '';
$verified = false;
$showVerifyForm = false;
$attempt = $_SESSION['payment_attempts'][$id] ?? null;
$valid = preg_match('/^[0-9a-f]{32}$/D', $id) && is_array($attempt) && in_array($provider, ['paypal', 'authorize'], true) && ($attempt['provider'] ?? '') === $provider;
if (!$valid) {
    http_response_code(400);
    $message = 'This payment session is unavailable. Your cart has not been cleared.';
} elseif ($result === 'cancel') {
    $title = 'Payment cancelled';
    $message = 'Your cart has been kept. You can return to the store to try again.';
} elseif ($result !== 'return') {
    http_response_code(400);
    $message = 'The payment return address is invalid. Your cart has not been cleared.';
} else {
    try {
        $pdo = db();
        $order = payment_order($pdo, $id, $provider);
        $remote = (string)$attempt['remote'];
        if (!hash_equals($remote, (string)($order['provider_order_id'] ?? ''))) throw new RuntimeException('Payment session does not match this order.');
        if ($order['status'] === 'paid') {
            $verified = true;
        } elseif ($provider === 'paypal') {
            $token = (string)($_GET['token'] ?? '');
            if (!hash_equals($remote, $token) || !preg_match('/^[A-Za-z0-9-]{1,40}$/D', $token)) throw new RuntimeException('The PayPal order could not be matched to this session.');
            try {
                $paypal = paypal_post('/v2/checkout/orders/' . rawurlencode($remote) . '/capture', (object)[], 'capture-' . $id);
            } catch (Throwable $captureError) {
                // If the capture succeeded but its response was lost, ask PayPal for the authoritative order state.
                $paypal = paypal_get('/v2/checkout/orders/' . rawurlencode($remote));
            }
            $transaction = verify_paypal_capture($paypal, $remote, $id, (int)$order['total_cents']);
            payment_mark_paid($pdo, $id, 'paypal', $remote, $transaction);
            $verified = true;
        } else {
            // A hosted-form return is not proof of payment. Verify the receipt's transaction ID with Authorize.Net.
            $showVerifyForm = true;
            if (empty($_SESSION['payment_verify_nonce'][$id])) $_SESSION['payment_verify_nonce'][$id] = bin2hex(random_bytes(24));
            if ($_SERVER['REQUEST_METHOD'] === 'POST') {
                $nonce = (string)($_POST['nonce'] ?? '');
                if (!hash_equals($_SESSION['payment_verify_nonce'][$id], $nonce)) throw new RuntimeException('Verification session expired.');
                $transId = trim((string)($_POST['transaction_id'] ?? ''));
                if (!preg_match('/^[0-9]{1,25}$/D', $transId)) throw new InvalidArgumentException('Enter the transaction ID from the Authorize.Net receipt.');
                $response = authorize_request(['getTransactionDetailsRequest' => ['transId' => $transId]]);
                $tx = $response['transaction'] ?? [];
                verify_authorize_capture($tx, $transId, $remote, (int)$order['total_cents']);
                payment_mark_paid($pdo, $id, 'authorize', $remote, $transId);
                $verified = true;
                $showVerifyForm = false;
            } else {
                $message = 'Returning from the hosted form does not confirm payment. Enter the transaction ID from your sandbox receipt to verify it.';
            }
        }
        if ($verified) {
            $title = 'Sandbox payment verified';
            $message = 'The payment provider confirmed this sandbox transaction. Your order reference is ' . $id . '.';
        }
    } catch (Throwable $error) {
        error_log('Sandbox payment verification: ' . get_class($error));
        $safe = ($error instanceof RuntimeException || $error instanceof InvalidArgumentException) && !($error instanceof PDOException) ? $error->getMessage() : 'Unable to verify payment at this time.';
        $message = $safe . ' Your cart has been kept. Check the provider before trying another payment.';
    }
}
$clearCart = $verified && empty($_SESSION['payment_cart_clear_emitted'][$id]);
if ($clearCart) $_SESSION['payment_cart_clear_emitted'][$id] = true;
function esc(string $s): string { return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
?>
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title><?= esc($title) ?> | Dream Walls Studio</title><link rel="stylesheet" href="style.css"><style>main.payment-return{display:block;max-width:620px;margin:8vh auto;padding:30px}main.payment-return h1{font-size:2rem;line-height:1.2;margin-bottom:1rem}main.payment-return p{margin:1rem 0}main.payment-return form{display:grid;gap:12px;margin:24px 0}main.payment-return input{padding:12px;border:1px solid #999;font:inherit}main.payment-return a{display:inline-block;text-decoration:underline}</style></head>
<body><main class="payment-return"><h1><?= esc($title) ?></h1><p role="status"><?= esc($message) ?></p>
<?php if ($showVerifyForm && !$verified): ?>
<form method="post"><label for="transaction_id">Authorize.Net sandbox transaction ID</label><input id="transaction_id" name="transaction_id" inputmode="numeric" pattern="[0-9]+" required><input type="hidden" name="nonce" value="<?= esc($_SESSION['payment_verify_nonce'][$id] ?? '') ?>"><button type="submit" class="button button-gold">Verify sandbox payment</button></form>
<?php endif; ?>
<a href="index.php">Return to the store</a></main>
<?php if ($clearCart):
    $snapshot = [];
    foreach (($attempt['items'] ?? []) as $item) $snapshot[(string)$item['id']] = (int)$item['quantity'];
?>
<script>
try {
  const paid = <?= json_encode($snapshot, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;
  const key = 'dreamwalls-demo-cart-v1';
  const current = JSON.parse(localStorage.getItem(key) || '{}');
  const keys = Object.keys(paid);
  if (Object.keys(current).length === keys.length && keys.every(id => current[id] === paid[id])) localStorage.removeItem(key);
} catch (_) { /* A verified order remains recorded even when browser storage is unavailable. */ }
</script>
<?php endif; ?>
</body></html>
