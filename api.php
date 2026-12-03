<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function reply(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
$route = $_GET['route'] ?? '';
if ($route === 'catalog' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    try {
        $database = db();
        reply(200, ['categories' => fetch_categories($database), 'products' => fetch_products($database)]);
    } catch (Throwable $error) {
        error_log('Catalog error: ' . $error->getMessage());
        reply(503, ['error' => 'The catalog is temporarily unavailable.']);
    }
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') reply(405, ['error' => 'Method not allowed.']);
if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) reply(415, ['error' => 'JSON is required.']);
if (isset($_SERVER['HTTP_ORIGIN'])) {
    $origin = parse_url($_SERVER['HTTP_ORIGIN']);
    $host = ($origin['host'] ?? '') . (isset($origin['port']) ? ':' . $origin['port'] : '');
    if (!in_array($origin['scheme'] ?? '', ['http', 'https'], true) || strcasecmp($host, $_SERVER['HTTP_HOST'] ?? '') !== 0) {
        reply(403, ['error' => 'Origin not allowed.']);
    }
}
$raw = file_get_contents('php://input', false, null, 0, 16385);
if ($raw === false || strlen($raw) > 16384) reply(413, ['error' => 'Request is too large.']);
try {
    $body = json_decode($raw, true, 32, JSON_THROW_ON_ERROR);
    if (!is_array($body)) throw new InvalidArgumentException('Invalid request.');
    $database = db();
    switch ($route) {
        case 'orders':
            if (!isset($body['items'], $body['customer']) || !is_array($body['items']) || !is_array($body['customer'])) {
                throw new InvalidArgumentException('Please complete your cart and contact details.');
            }
            $cart = validate_cart($database, $body['items']);
            $order = create_order($database, $body['customer'], $cart);
            reply(201, $order);
        case 'subscriptions':
            $email = clean_field($body['email'] ?? '', 254);
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) throw new InvalidArgumentException('Please enter a valid email address.');
            $statement = $database->prepare('INSERT INTO newsletter_subscriptions (email) VALUES (?) ON DUPLICATE KEY UPDATE email = VALUES(email)');
            $statement->execute([$email]);
            reply(201, ['message' => 'Subscription saved.']);
        case 'samples':
            $customer = validate_customer(is_array($body['customer'] ?? null) ? $body['customer'] : $body);
            $id = filter_var($body['productId'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            if (!$id) throw new InvalidArgumentException('Please select a wallpaper.');
            $check = $database->prepare('SELECT id FROM products WHERE id = ?');
            $check->execute([$id]);
            if (!$check->fetch()) throw new InvalidArgumentException('Please select a valid wallpaper.');
            $statement = $database->prepare('INSERT INTO sample_requests (customer_name, email, address, product_id) VALUES (?, ?, ?, ?)');
            $statement->execute([$customer['name'], $customer['email'], $customer['address'], $id]);
            reply(201, ['id' => $database->lastInsertId(), 'status' => 'received']);
        default:
            reply(404, ['error' => 'Not found.']);
    }
} catch (InvalidArgumentException | JsonException $error) {
    reply(400, ['error' => $error instanceof JsonException ? 'Invalid JSON.' : $error->getMessage()]);
} catch (Throwable $error) {
    error_log('API error: ' . $error->getMessage());
    reply(503, ['error' => 'Unable to save your request. Please try again.']);
}
