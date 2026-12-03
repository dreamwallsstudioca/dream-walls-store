<?php
/* Sandbox-only payment helpers. Never send card data through this application. */
declare(strict_types=1);
require_once __DIR__ . '/db.php';

function payment_session(): bool {
    if (session_status() === PHP_SESSION_ACTIVE) return true;
    $dir = session_save_path();
    if ($dir === '' || !is_dir($dir) || !is_writable($dir)) session_save_path(sys_get_temp_dir());
    session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax', 'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off']);
    return @session_start();
}
function payment_error(string $message, int $status = 400): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['error' => $message]);
    exit;
}
function payment_json(array $value): never {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($value, JSON_UNESCAPED_SLASHES);
    exit;
}
function payment_env(string $name): string {
    return trim((string) getenv($name));
}
function payment_return_base(): string {
    $configured = payment_env('PAYMENT_RETURN_URL');
    if ($configured !== '') {
        $parts = parse_url($configured);
        if (!$parts || ($parts['scheme'] ?? '') !== 'https' || empty($parts['host']) || isset($parts['query']) || isset($parts['fragment']) || isset($parts['user'])) {
            throw new RuntimeException('PAYMENT_RETURN_URL must be a full HTTPS URL without a query string.');
        }
        return $configured;
    }
    $host = $_SERVER['HTTP_HOST'] ?? '';
    if (!preg_match('/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/D', $host)) {
        throw new RuntimeException('Set PAYMENT_RETURN_URL to the HTTPS address of payment-return.php.');
    }
    $dir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/payments.php'));
    return 'http://' . $host . ($dir === '/' || $dir === '.' ? '' : rtrim($dir, '/')) . '/payment-return.php';
}
function payment_url(string $provider, string $orderId, string $result): string {
    return payment_return_base() . '?' . http_build_query(['provider' => $provider, 'order' => $orderId, 'result' => $result]);
}
function payment_request(string $url, array $headers, string $body, ?string $basicAuth = null): array {
    if (!function_exists('curl_init')) throw new RuntimeException('The PHP cURL extension is required for sandbox payments.');
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_FOLLOWLOCATION => false]);
    if ($basicAuth !== null) { curl_setopt($ch, CURLOPT_USERPWD, $basicAuth); curl_setopt($ch, CURLOPT_HTTPAUTH, CURLAUTH_BASIC); }
    $raw = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if (!is_string($raw) || $code < 200 || $code >= 300) throw new RuntimeException('The sandbox provider could not complete the request. Please try again.');
    $decoded = json_decode(preg_replace('/^\xEF\xBB\xBF/', '', $raw), true);
    if (!is_array($decoded)) throw new RuntimeException('The sandbox provider returned an invalid response.');
    return $decoded;
}
function paypal_token(): string {
    $id = payment_env('PAYPAL_CLIENT_ID');
    $secret = payment_env('PAYPAL_CLIENT_SECRET');
    if ($id === '' || $secret === '') throw new RuntimeException('PayPal sandbox credentials are not configured.');
    $response = payment_request('https://api-m.sandbox.paypal.com/v1/oauth2/token', ['Accept: application/json', 'Content-Type: application/x-www-form-urlencoded'], 'grant_type=client_credentials', $id . ':' . $secret);
    if (empty($response['access_token'])) throw new RuntimeException('Unable to authenticate with PayPal Sandbox.');
    return $response['access_token'];
}
function paypal_post(string $path, array|object $body, string $requestId): array {
    return payment_request('https://api-m.sandbox.paypal.com' . $path, ['Content-Type: application/json', 'Authorization: Bearer ' . paypal_token(), 'PayPal-Request-Id: ' . $requestId, 'Prefer: return=representation'], json_encode($body, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
}
function paypal_get(string $path): array {
    if (!function_exists('curl_init')) throw new RuntimeException('The PHP cURL extension is required for sandbox payments.');
    $ch = curl_init('https://api-m.sandbox.paypal.com' . $path);
    curl_setopt_array($ch, [CURLOPT_HTTPHEADER => ['Accept: application/json', 'Authorization: Bearer ' . paypal_token()], CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_FOLLOWLOCATION => false]);
    $raw = curl_exec($ch); $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE); curl_close($ch);
    if (!is_string($raw) || $code < 200 || $code >= 300) throw new RuntimeException('Unable to verify the PayPal sandbox payment.');
    $data = json_decode($raw, true);
    if (!is_array($data)) throw new RuntimeException('PayPal returned an invalid verification response.');
    return $data;
}
function authorize_request(array $payload): array {
    $login = payment_env('AUTHORIZE_LOGIN_ID');
    $key = payment_env('AUTHORIZE_TRANSACTION_KEY');
    if ($login === '' || $key === '') throw new RuntimeException('Authorize.Net sandbox credentials are not configured.');
    $name = array_key_first($payload);
    $payload[$name]['merchantAuthentication'] = ['name' => $login, 'transactionKey' => $key];
    // API fields are order-sensitive: merchantAuthentication must come first.
    $payload[$name] = ['merchantAuthentication' => $payload[$name]['merchantAuthentication']] + $payload[$name];
    $result = payment_request('https://apitest.authorize.net/xml/v1/request.api', ['Content-Type: application/json'], json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
    if (($result['messages']['resultCode'] ?? '') !== 'Ok') throw new RuntimeException('Authorize.Net sandbox could not complete the request.');
    return $result;
}
function payment_cents($value): ?int {
    if (!is_string($value) && !is_int($value) && !is_float($value)) return null;
    $str = (string)$value;
    if (!preg_match('/^([0-9]+)(?:\.([0-9]{1,2}))?$/D', $str, $m)) return null;
    if (strlen($m[1]) > 8) return null;
    return (int)$m[1] * 100 + (int)str_pad($m[2] ?? '', 2, '0');
}
function payment_mark_paid(PDO $pdo, string $id, string $provider, string $providerOrder, string $transaction): void {
    $stmt = $pdo->prepare("UPDATE orders SET status = 'paid', provider_transaction_id = ? WHERE id = ? AND payment_provider = ? AND provider_order_id = ? AND (status = 'pending' OR (status = 'paid' AND provider_transaction_id = ?))");
    $stmt->execute([$transaction, $id, $provider, $providerOrder, $transaction]);
    if ($stmt->rowCount() === 0) {
        $check = $pdo->prepare("SELECT id FROM orders WHERE id = ? AND status = 'paid' AND payment_provider = ? AND provider_order_id = ? AND provider_transaction_id = ?");
        $check->execute([$id, $provider, $providerOrder, $transaction]);
        if (!$check->fetch()) throw new RuntimeException('Unable to record verified payment. Contact the store with your transaction ID.');
    }
}
function payment_order(PDO $pdo, string $id, string $provider): array {
    $stmt = $pdo->prepare('SELECT * FROM orders WHERE id = ? AND payment_provider = ?');
    $stmt->execute([$id, $provider]);
    $order = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$order) throw new RuntimeException('Payment order was not found.');
    return $order;
}

function verify_paypal_capture(array $data, string $remote, string $local, int $cents): string {
    $unit = $data['purchase_units'][0] ?? [];
    $captures = $unit['payments']['captures'] ?? [];
    $capture = count($captures) === 1 ? $captures[0] : [];
    $transaction = (string)($capture['id'] ?? '');
    if (($data['id'] ?? '') !== $remote || ($data['status'] ?? '') !== 'COMPLETED' || ($unit['reference_id'] ?? '') !== $local ||
        ($capture['status'] ?? '') !== 'COMPLETED' || ($capture['amount']['currency_code'] ?? '') !== 'USD' ||
        payment_cents($capture['amount']['value'] ?? null) !== $cents || !preg_match('/^[A-Za-z0-9-]{1,100}$/D', $transaction)) {
        throw new RuntimeException('PayPal has not confirmed a completed matching payment. Check your sandbox account before retrying.');
    }
    return $transaction;
}
function verify_authorize_capture(array $tx, string $transId, string $invoice, int $cents): string {
    if (($tx['transId'] ?? '') !== $transId || ($tx['order']['invoiceNumber'] ?? '') !== $invoice ||
        ($tx['transactionType'] ?? '') !== 'authCaptureTransaction' || (string)($tx['responseCode'] ?? '') !== '1' ||
        !in_array($tx['transactionStatus'] ?? '', ['capturedPendingSettlement', 'settledSuccessfully'], true) ||
        payment_cents($tx['authAmount'] ?? null) !== $cents || payment_cents($tx['settleAmount'] ?? null) !== $cents) {
        throw new RuntimeException('That transaction is not a completed matching payment. Your order remains pending.');
    }
    return $transId;
}
