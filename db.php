<?php
declare(strict_types=1);

function db(): PDO {
    static $connection = null;
    if ($connection instanceof PDO) return $connection;
    $host = getenv('DB_HOST') ?: '127.0.0.1';
    $port = getenv('DB_PORT') ?: '3306';
    $name = getenv('DB_NAME') ?: 'dreamwalls';
    $user = getenv('DB_USER') ?: 'root';
    $password = getenv('DB_PASSWORD') ?: '';
    $dsn = "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4";
    $connection = new PDO($dsn, $user, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $connection;
}

function fetch_categories(PDO $db): array {
    return $db->query('SELECT id, name, slug, image_tile FROM categories ORDER BY id')->fetchAll();
}

function fetch_products(PDO $db, string $sort = 'id', int $limit = 0): array {
    $order = match ($sort) {
        'new' => 'p.created_at DESC, p.id DESC',
        'popular' => 'rating_average DESC, rating_count DESC, p.id DESC',
        default => 'p.id ASC',
    };
    $sql = "SELECT p.id, p.name, p.description, p.price_cents, p.image_tile, p.created_at,
            TRIM(CONCAT(p.room_tags, ' ', COALESCE((SELECT GROUP_CONCAT(c.slug SEPARATOR ' ')
              FROM product_categories pc JOIN categories c ON c.id = pc.category_id WHERE pc.product_id = p.id), ''))) AS tags,
            (SELECT COUNT(*) FROM ratings r WHERE r.product_id = p.id) AS rating_count,
            (SELECT ROUND(AVG(r.score), 1) FROM ratings r WHERE r.product_id = p.id) AS rating_average,
            (SELECT COUNT(*) FROM ratings r WHERE r.product_id = p.id AND r.is_sample = 1) AS rating_example_count
            FROM products p ORDER BY {$order}";
    if ($limit > 0) $sql .= ' LIMIT ' . min($limit, 100);
    return $db->query($sql)->fetchAll();
}

function clean_field($value, int $max): string {
    if (!is_string($value)) return '';
    $value = trim($value);
    if (mb_strlen($value, 'UTF-8') > $max) throw new InvalidArgumentException('A field is too long.');
    return $value;
}

function validate_customer(array $customer): array {
    $name = clean_field($customer['name'] ?? '', 200);
    $email = clean_field($customer['email'] ?? '', 254);
    $address = clean_field($customer['address'] ?? '', 500);
    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $address === '') {
        throw new InvalidArgumentException('Please provide a name, valid email, and address.');
    }
    return ['name' => $name, 'email' => $email, 'address' => $address];
}

function validate_cart(PDO $db, array $items): array {
    if (!$items || count($items) > 100) throw new InvalidArgumentException('Please add products to your cart.');
    $query = $db->prepare('SELECT id, name, price_cents FROM products WHERE id = ?');
    $seen = [];
    $valid = [];
    $total = 0;
    foreach ($items as $item) {
        if (!is_array($item)) throw new InvalidArgumentException('Invalid cart item.');
        $id = filter_var($item['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $qty = $item['quantity'] ?? null;
        if (!$id || !is_int($qty) || $qty < 1 || $qty > 99 || isset($seen[$id])) {
            throw new InvalidArgumentException('Invalid cart item.');
        }
        $seen[$id] = true;
        $query->execute([$id]);
        $product = $query->fetch();
        if (!$product) throw new InvalidArgumentException('A product in your cart is no longer available.');
        $price = (int)$product['price_cents'];
        $valid[] = ['id' => (int)$id, 'name' => $product['name'], 'quantity' => $qty, 'price_cents' => $price];
        $total += $price * $qty;
    }
    return ['items' => $valid, 'total_cents' => $total];
}

function create_order(PDO $db, array $customer, array $cart, string $paymentMethod = 'request'): array {
    $customer = validate_customer($customer);
    if (!in_array($paymentMethod, ['request', 'paypal', 'authorize'], true)) throw new InvalidArgumentException('Invalid payment method.');
    if (empty($cart['items']) || !isset($cart['total_cents'])) throw new InvalidArgumentException('The cart is empty.');
    $id = bin2hex(random_bytes(16));
    $db->beginTransaction();
    try {
        $insert = $db->prepare('INSERT INTO orders (id, customer_name, email, address, total_cents, status, payment_provider) VALUES (?, ?, ?, ?, ?, ?, ?)');
        $insert->execute([$id, $customer['name'], $customer['email'], $customer['address'], $cart['total_cents'], 'pending', $paymentMethod]);
        $insertItem = $db->prepare('INSERT INTO order_items (order_id, product_id, name, price_cents, quantity) VALUES (?, ?, ?, ?, ?)');
        foreach ($cart['items'] as $item) $insertItem->execute([$id, $item['id'], $item['name'], $item['price_cents'], $item['quantity']]);
        $db->commit();
    } catch (Throwable $error) {
        $db->rollBack();
        throw $error;
    }
    return ['id' => $id, 'totalCents' => (int)$cart['total_cents'], 'status' => 'pending'];
}
