<?php
require_once __DIR__ . '/db.php';
$products = $categories = $newProducts = $popularProducts = [];
$catalogError = false;
try {
    $database = db();
    $categories = fetch_categories($database);
    $products = fetch_products($database);
    $newProducts = fetch_products($database, 'new', 4);
    $popularProducts = array_values(array_filter(fetch_products($database, 'popular', 4), static function ($p) { return (int)$p['rating_count'] > 0; }));
} catch (Throwable $error) {
    $catalogError = true;
    error_log('Catalog unavailable: ' . $error->getMessage());
}
function h($value): string { return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function product_slug(array $product): string {
    $slug = strtolower(trim(preg_replace('/[^a-z0-9]+/i', '-', $product['name']), '-'));
    return ($slug ?: 'wallpaper') . '-' . (int)$product['id'];
}
$detail = null;
if (isset($_GET['product'])) {
    foreach ($products as $candidate) {
        if (product_slug($candidate) === $_GET['product']) { $detail = $candidate; break; }
    }
    if (!$detail) http_response_code($catalogError ? 503 : 404);
}
function productCard(array $product): void {
    $id = (int)$product['id'];
    $name = h($product['name']);
    $price = (int)$product['price_cents'];
    $tile = max(1, min(12, (int)$product['image_tile']));
    $tags = h($product['tags']);
    ?>
    <article class="product-card" data-id="<?= $id ?>" data-name="<?= $name ?>" data-price="<?= number_format($price / 100, 2, '.', '') ?>" data-tags="<?= $tags ?>">
      <button class="photo product-image-zoom" type="button" data-zoom="<?= $tile ?>" aria-label="Enlarge <?= $name ?> image"><span class="atlas tile-<?= $tile ?>"></span><span class="zoom-hint">View image</span></button>
      <div class="product-copy"><h3><a href="product/<?= h(product_slug($product)) ?>"><?= $name ?></a></h3><p class="product-price">$<?= number_format($price / 100, 2) ?> / roll</p>
      <p class="product-description"><?= h($product['description']) ?></p>
      <?php if ((int)$product['rating_count'] > 0): ?><p class="product-rating"><?= number_format((float)$product['rating_average'], 1) ?> / 5 &middot; <?= (int)$product['rating_count'] ?> ratings<?php if ((int)$product['rating_example_count'] > 0): ?> (includes sample ratings)<?php endif; ?></p><?php endif; ?>
      <div class="product-actions"><button type="button" class="button button-gold add-cart">Add to Cart</button><button type="button" class="button button-outline buy-now">Buy Now</button></div></div>
    </article>
    <?php
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <base href="<?= h(rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'])), '/')) ?>/">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="Dream Walls Studio wallpaper shop — a responsive HTML5 and CSS3 student mockup.">
  <title><?= $detail ? h($detail['name']) . ' | ' : '' ?>Dream Walls Studio | Wallpaper That Transforms Your Space</title>
  <link rel="stylesheet" href="style.css">
  <link rel="stylesheet" href="extras.css">
  <script src="script.js" defer></script>
  <script src="extras.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <svg class="icon-library" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
    <symbol id="icon-diamond" viewBox="0 0 24 24"><path d="m3 8 4-5h10l4 5-9 13L3 8Z M3 8h18M7 3l5 18 5-18M7 8l5-5 5 5"/></symbol>
    <symbol id="icon-truck" viewBox="0 0 24 24"><path d="M2 4h12v13H2zM14 9h4l4 5v3h-8M18 9v5h4"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></symbol>
    <symbol id="icon-pin" viewBox="0 0 24 24"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></symbol>
    <symbol id="icon-search" viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></symbol>
    <symbol id="icon-cart" viewBox="0 0 24 24"><path d="M1 3h3l3 13h12l3-10H5M8 20h.01M18 20h.01"/><circle cx="8" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></symbol>
    <symbol id="icon-arrow" viewBox="0 0 24 24"><path d="M3 12h18m-6-6 6 6-6 6"/></symbol>
    <symbol id="icon-shield" viewBox="0 0 24 24"><path d="m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6l9-4Z"/></symbol>
    <symbol id="icon-gear" viewBox="0 0 24 24"><path d="m9 2-.6 3-2 .9-2.6-1.5L1 9l2.4 2v2L1 15l2.8 4.6 2.6-1.5 2 .9.6 3h6l.6-3 2-.9 2.6 1.5L23 15l-2.4-2v-2L23 9l-2.8-4.6-2.6 1.5-2-.9L15 2H9Z"/><circle cx="12" cy="12" r="4"/></symbol>
    <symbol id="icon-wrench" viewBox="0 0 24 24"><path d="M14 6a6 6 0 0 0-8 8L2 18a3 3 0 0 0 4 4l8-8a6 6 0 0 0 8-8l-4 4-4-4 4-4a6 6 0 0 0-4 4Z"/></symbol>
    <symbol id="icon-lock" viewBox="0 0 24 24"><rect x="3" y="10" width="18" height="13" rx="1"/><path d="M7 10V6a5 5 0 0 1 10 0v4M12 15v4"/><circle cx="12" cy="15" r="1"/></symbol>
    <symbol id="icon-headset" viewBox="0 0 24 24"><path d="M3 15v-3a9 9 0 0 1 18 0v6c0 4-5 4-8 4M3 12H1v7h5v-7H3M21 12h2v7h-5v-7h3"/></symbol>
    <symbol id="icon-phone" viewBox="0 0 24 24"><path d="m5 2 4 5-3 3c2 4 4 6 8 8l3-3 5 4-2 4C10 24 0 14 1 4l4-2Z"/></symbol>
    <symbol id="icon-mail" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="1"/><path d="m2 5 10 8L22 5"/></symbol>
    <symbol id="icon-instagram" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="5"/><circle cx="18" cy="6" r=".7"/></symbol>
    <symbol id="icon-facebook" viewBox="0 0 24 24"><path d="M14 22V13h3l1-4h-4V6c0-1 1-2 3-2h1V1h-3c-4 0-6 2-6 6v2H6v4h3v9"/></symbol>
    <symbol id="icon-pinterest" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m8 22 4-15M9 13c-3-7 8-9 8-3 0 6-7 7-6 1"/></symbol>
    <symbol id="icon-youtube" viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="5"/><path d="m10 8 6 4-6 4V8Z"/></symbol>
  </defs></svg>
  <div class="announcement" aria-label="Shop benefits">
    <span><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-diamond"/></svg> Samples available</span>
    <span><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-truck"/></svg> Premium wallpaper for every space</span>
    <span><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-pin"/></svg> San Diego installation available</span>
  </div>
  <header class="site-header">
    <div class="header-main">
      <a class="brand" href="#home" aria-label="Dream Walls Studio home">DREAM WALLS<span>STUDIO</span></a>
      <form class="search-box" id="search-form" role="search">
        <svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-search"/></svg>
        <label class="sr-only" for="wallpaper-search">Search wallpaper</label>
        <input id="wallpaper-search" type="search" placeholder="Search wallpaper by style, color, or room..." autocomplete="off" list="search-suggestions"><datalist id="search-suggestions"><?php foreach ($products as $product): ?><option value="<?= h($product['name']) ?>"><?php endforeach; ?><?php foreach ($categories as $category): ?><option value="<?= h($category['name']) ?>"><?php endforeach; ?></datalist>
        <button class="search-submit" type="submit" aria-label="Search products">Search</button>
      </form>
      <button class="cart" type="button" aria-label="Open shopping cart"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-cart"/></svg><span id="cart-count">0</span></button>
    </div>
    <nav class="main-nav" aria-label="Main navigation">
      <a class="current" href="#home" aria-current="page">Home</a>
      <a href="#featured">Shop</a>
      <a href="#categories">Collections</a>
      <?php foreach ($categories as $category): ?><a href="#featured" data-filter="<?= h($category['slug']) ?>"><?= h($category['name']) ?></a><?php endforeach; ?>
      <a href="#installation">Installation</a>
      <a href="#why-us">About</a>
      <a href="#contact">Contact</a>
    </nav>
  </header>
  <main id="main">
    <?php if (isset($_GET['product'])): ?>
    <section class="shop-section product-detail" aria-labelledby="detail-title">
      <p><a href="./#featured">&larr; All wallpaper</a></p>
      <?php if ($detail): ?>
      <article class="product-card detail-layout" data-id="<?= (int)$detail['id'] ?>" data-name="<?= h($detail['name']) ?>" data-price="<?= number_format((int)$detail['price_cents'] / 100, 2, '.', '') ?>" data-tags="<?= h($detail['tags']) ?>">
        <button class="photo product-image-zoom detail-image" type="button" data-zoom="<?= max(1, min(12, (int)$detail['image_tile'])) ?>" aria-label="Enlarge <?= h($detail['name']) ?> image"><span class="atlas tile-<?= max(1, min(12, (int)$detail['image_tile'])) ?>"></span><span class="zoom-hint">View image</span></button>
        <div class="product-copy"><p class="eyebrow">DREAM WALLS STUDIO</p><h1 id="detail-title"><?= h($detail['name']) ?></h1>
        <p class="product-price">$<?= number_format((int)$detail['price_cents'] / 100, 2) ?> / roll</p><p><?= h($detail['description']) ?></p>
        <?php if ((int)$detail['rating_count'] > 0): ?><p class="product-rating"><?= number_format((float)$detail['rating_average'], 1) ?> / 5 &middot; <?= (int)$detail['rating_count'] ?> ratings<?= (int)$detail['rating_example_count'] ? ' (includes sample ratings)' : '' ?></p><?php endif; ?>
        <div class="product-actions"><button type="button" class="button button-gold add-cart">Add to Cart</button><button type="button" class="button button-outline buy-now">Buy Now</button></div></div>
      </article>
      <?php else: ?><h1 id="detail-title"><?= $catalogError ? 'Catalog temporarily unavailable' : 'Product not found' ?></h1><?php endif; ?>
    </section>
    <?php else: ?>
    <section class="hero" id="home" aria-labelledby="hero-title">
      <img class="hero-image" src="assets/hero-editorial.png" alt="A sunlit living room with a cream sofa and softly textured wallpaper" width="1672" height="941" fetchpriority="high">
      <div class="hero-copy">
        <p class="eyebrow">THOUGHTFULLY DESIGNED SPACES</p>
        <h1 id="hero-title">A beautiful room<br>starts with the walls.</h1>
        <p class="hero-description">Discover wallpaper that brings texture, warmth, <br>and a little more character home.</p>
        <div class="hero-actions">
          <a class="button button-gold" href="#featured">Explore wallpaper <svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-arrow"/></svg></a>
          <button class="button button-outline" type="button">Order Samples</button>
        </div>
      </div>
    </section>
    <?php endif; ?>

    <section class="shop-section featured" id="featured" aria-labelledby="featured-title">
      <div class="section-heading"><h2 id="featured-title">The wallpaper edit</h2><p>Considered designs for every kind of space.</p></div>
      <?php if ($catalogError): ?><p class="catalog-error" role="alert">The catalog is unavailable. Please check the database setup in README.md.</p><?php endif; ?>
      <div class="catalog-toolbar"><p id="catalog-status" aria-live="polite">Showing <?= count($products) ?> wallpapers</p><button class="reset-filter" id="reset-filter" type="button" hidden>Show all products</button></div>
      <div class="four-grid product-grid" id="product-grid"><?php foreach ($products as $product) { productCard($product); } ?></div>
    </section>

    <section class="shop-section new-arrivals" id="new-arrivals" aria-labelledby="new-title">
      <div class="section-heading"><h2 id="new-title">New arrivals</h2><p>Fresh additions to the collection.</p></div>
      <div class="four-grid product-grid"><?php foreach ($newProducts as $product) { productCard($product); } ?></div>
    </section>
    <section class="shop-section popular-products" id="popular-products" aria-labelledby="popular-title">
      <div class="section-heading"><h2 id="popular-title">Popular products</h2><p>Ranked by ratings. Sample ratings are labeled.</p></div>
      <?php if (!$popularProducts): ?><p class="catalog-empty">Ratings will appear here when products have been rated.</p><?php endif; ?>
      <div class="four-grid product-grid"><?php foreach ($popularProducts as $product) { productCard($product); } ?></div>
    </section>

    <section class="shop-section categories" id="categories" aria-labelledby="category-title">
      <div class="section-heading"><h2 id="category-title">Explore the collections</h2><p>Find a look that feels like home.</p></div>
      <div class="four-grid">
        <?php foreach ($categories as $category): $categoryTile = max(1, min(12, (int)$category['image_tile'])); ?>
        <a class="image-link" data-filter="<?= h($category['slug']) ?>" href="#featured"><span class="photo" role="img" aria-label="<?= h($category['name']) ?> wallpaper"><span class="atlas tile-<?= $categoryTile ?>"></span></span><span><?= h($category['name']) ?></span></a>
        <?php endforeach; ?>
      </div>
    </section>

    <section class="shop-section rooms" id="rooms" aria-labelledby="room-title">
      <div class="section-heading"><h2 id="room-title">Find your room</h2><p>A little inspiration for wherever you are decorating.</p></div>
      <div class="four-grid">
        <a class="image-link" data-filter="living" href="#featured"><span class="photo " role="img" aria-label="Botanical wallpaper in a warm neutral living room"><span class="atlas tile-12"></span></span><span>Living Room <span class="chevron">›</span></span></a>
        <a class="image-link" data-filter="bedroom" href="#featured"><span class="photo " role="img" aria-label="Neutral bedroom with upholstered headboard and bedside lamps"><span class="atlas tile-7"></span></span><span>Bedroom <span class="chevron">›</span></span></a>
        <a class="image-link" data-filter="bathroom" href="#featured"><span class="photo " role="img" aria-label="Botanical bathroom with brass mirror and fixtures"><span class="atlas tile-8"></span></span><span>Bathroom <span class="chevron">›</span></span></a>
        <a class="image-link" data-filter="kids" href="#featured"><span class="photo " role="img" aria-label="Blush botanical nursery with canopy and teddy bears"><span class="atlas tile-9"></span></span><span>Kids Room <span class="chevron">›</span></span></a>
      </div>
    </section>

    <section class="installation" id="installation" aria-labelledby="installation-title">
      <span class="photo installation-image" role="img" aria-label="Installer smoothing botanical wallpaper with a professional tool"><span class="atlas tile-10"></span></span>
      <div class="installation-copy">
        <h2 id="installation-title">Need Professional<br>
Wallpaper Installation?</h2>
        <p>Dream Walls Studio provides professional wallpaper<br class="desktop-only">installation and wall preparation services in San Diego.</p>
        <a class="button button-gold" href="mailto:dreamwallsca@gmail.com?subject=Wallpaper%20installation%20quote">Request a Quote <svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-arrow"/></svg></a>
      </div>
      <div class="installation-features">
        <div><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-gear"/></svg><p><strong>Expert Installation</strong><span>Flawless, professional results.</span></p></div>
        <div><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-shield"/></svg><p><strong>Wall Preparation</strong><span>Proper prep for lasting beauty.</span></p></div>
        <div><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-pin"/></svg><p><strong>Servicing San Diego</strong><span>Residential and commercial.</span></p></div>
      </div>
    </section>

    <section class="shop-section why-us" id="why-us" aria-labelledby="why-title">
      <div class="section-heading"><h2 id="why-title">Why Shop With Us</h2></div>
      <div class="four-grid">
        <div class="benefit"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-diamond"/></svg><p><strong>Quality Materials</strong><span>Premium wallpaper<br>
from trusted brands.</span></p></div>
        <div class="benefit"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-wrench"/></svg><p><strong>Professional Installation</strong><span>Expert installation services<br>
available in San Diego.</span></p></div>
        <div class="benefit"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-lock"/></svg><p><strong>Order Requests</strong><span>Save your selection as<br>an order request.</span></p></div>
        <div class="benefit"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-headset"/></svg><p><strong>Fast Support</strong><span>Get help from our team<br>
whenever you need it.</span></p></div>
      </div>
    </section>

    <section class="newsletter" aria-labelledby="newsletter-title">
      <span class="photo newsletter-image" role="img" aria-label="Ceramic vases, leafy branches and books on a neutral console"><span class="atlas tile-11"></span></span>
      <div class="newsletter-copy"><h2 id="newsletter-title">Get Wallpaper Inspiration</h2><p>Receive new collections, design ideas, and special offers.</p></div>
      <form class="newsletter-form" id="newsletter-form">
        <label class="sr-only" for="newsletter-email">Your email address</label>
        <input id="newsletter-email" type="email" required placeholder="Your email address" autocomplete="email">
        <button class="button button-gold" type="submit">Subscribe</button>
      </form>
      <p id="newsletter-status" class="newsletter-status" role="status" aria-live="polite"></p>
    </section>
  </main>

  <footer class="site-footer" id="contact">
    <div class="footer-main">
      <div class="footer-brand">
        <a class="brand" href="#home">DREAM WALLS<span>STUDIO</span></a>
        <p>Premium wallpaper and professional<br>
installation services in San Diego.</p>
        <div class="social-links" aria-label="Social media preview">
          <button type="button" aria-label="Instagram"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-instagram"/></svg></button>
          <button type="button" aria-label="Facebook"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-facebook"/></svg></button>
          <button type="button" aria-label="Pinterest"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-pinterest"/></svg></button>
          <button type="button" aria-label="YouTube"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-youtube"/></svg></button>
        </div>
      </div>
      <div class="footer-column"><h3>Shop</h3><a href="#featured">All Wallpaper</a><a href="#new-arrivals">New Arrivals</a><a href="#popular-products">Popular Products</a><a href="#categories">Collections</a><a href="#rooms">Shop by Room</a></div>
      <div class="footer-column"><h3>Customer Service</h3><a href="mailto:dreamwallsca@gmail.com">Contact Us</a><button type="button">Shipping &amp; Returns</button><a href="#installation">Installation Services</a><button type="button">FAQ</button><button type="button">Product Care</button></div>
      <div class="footer-column"><h3>About</h3><a href="#why-us">Our Story</a><button type="button">Blog</button><button type="button">Trade Program</button></div>
      <div class="footer-column footer-contact"><h3>Contact</h3><p><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-pin"/></svg> San Diego, CA</p><a href="tel:+16197710771"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-phone"/></svg> (619) 771-0771</a><a href="mailto:dreamwallsca@gmail.com"><svg class="icon " aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-mail"/></svg> dreamwallsca@gmail.com</a></div>
    </div>
    <div class="footer-bottom"><p>© 2024 Dream Walls Studio. All rights reserved.</p><div><button type="button">Privacy Policy</button><span aria-hidden="true">|</span><button type="button">Terms of Service</button></div></div>
  </footer>
  <dialog id="cart-dialog" class="store-dialog" aria-labelledby="cart-title">
    <div class="dialog-header"><h2 id="cart-title">Your Cart</h2><button class="dialog-close" type="button" data-close="cart-dialog" aria-label="Close cart">×</button></div>
    <div id="cart-items" aria-live="polite"></div>
    <div class="cart-total"><strong>Subtotal</strong><strong id="cart-total">$0.00</strong></div>
    <p class="demo-note">Choose a test payment method or submit an order request. No real payments are processed.</p>
    <button class="button button-gold" id="checkout-start" type="button">Continue to checkout</button>
    <form id="checkout-form" class="checkout-form" hidden>
      <h3>Contact and delivery details</h3>
      <label for="checkout-name">Full name</label>
      <input id="checkout-name" name="name" autocomplete="name" required maxlength="120">
      <label for="checkout-email">Email address</label>
      <input id="checkout-email" name="email" type="email" autocomplete="email" required maxlength="254">
      <label for="checkout-address">Delivery address</label>
      <textarea id="checkout-address" name="address" autocomplete="street-address" required maxlength="500" rows="3"></textarea>
      <fieldset class="payment-options"><legend>Payment method</legend><label><input type="radio" name="payment" value="request" checked> Order request</label><label><input type="radio" name="payment" value="paypal"> PayPal sandbox</label><label><input type="radio" name="payment" value="authorize"> Authorize.Net sandbox</label></fieldset>
      <button class="button button-gold" id="checkout-submit" type="submit">Continue</button>
    </form>
    <p id="checkout-status" class="checkout-status" role="status" aria-live="polite"></p>
    <button class="button button-outline cart-continue" type="button" data-close="cart-dialog">Continue Shopping</button>
  </dialog>
  <dialog id="info-dialog" class="store-dialog" aria-labelledby="info-title">
    <div class="dialog-header"><h2 id="info-title">Information</h2><button class="dialog-close" type="button" data-close="info-dialog" aria-label="Close information">×</button></div>
    <p id="info-description"></p>
    <button class="button button-gold" type="button" data-close="info-dialog">Got it</button>
  </dialog>
  <div class="toast" id="store-toast" role="status" aria-live="polite"></div>
</body>
</html>

