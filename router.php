<?php
// Router for PHP's development server; Apache uses .htaccess instead.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($path === '/') {
    require __DIR__ . '/index.php';
    return true;
}
if (preg_match('~^/product/([a-z0-9-]+)$~', $path, $matches)) {
    $_GET['product'] = $matches[1];
    $_SERVER['SCRIPT_NAME'] = '/index.php';
    require __DIR__ . '/index.php';
    return true;
}
return false;
