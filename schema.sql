CREATE DATABASE IF NOT EXISTS dreamwalls CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE dreamwalls;

CREATE TABLE IF NOT EXISTS categories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(100) NOT NULL UNIQUE,
  image_tile TINYINT UNSIGNED NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS products (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  price_cents INT UNSIGNED NOT NULL,
  image_tile TINYINT UNSIGNED NOT NULL,
  room_tags VARCHAR(255) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS product_categories (
  product_id INT UNSIGNED NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (product_id, category_id),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS ratings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  score TINYINT UNSIGNED NOT NULL,
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CHECK (score BETWEEN 1 AND 5)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS newsletter_subscriptions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS orders (
  id CHAR(32) NOT NULL PRIMARY KEY,
  customer_name VARCHAR(200) NOT NULL,
  email VARCHAR(254) NOT NULL,
  address VARCHAR(500) NOT NULL,
  total_cents INT UNSIGNED NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  payment_provider VARCHAR(30) NOT NULL DEFAULT 'request',
  provider_order_id VARCHAR(255) DEFAULT NULL,
  provider_transaction_id VARCHAR(255) DEFAULT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS order_items (
  order_id CHAR(32) NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  name VARCHAR(200) NOT NULL,
  price_cents INT UNSIGNED NOT NULL,
  quantity TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (order_id, product_id),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS sample_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  customer_name VARCHAR(200) NOT NULL,
  email VARCHAR(254) NOT NULL,
  address VARCHAR(500) NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB;

-- Example catalog and clearly labeled sample ratings for the classroom demonstration.
INSERT IGNORE INTO categories (id, name, slug, image_tile) VALUES
 (1, 'Modern', 'modern', 2), (2, 'Floral', 'floral', 3),
 (3, 'Geometric', 'geometric', 4), (4, 'Textured', 'textured', 5);
INSERT IGNORE INTO products (id, name, description, price_cents, image_tile, room_tags, created_at) VALUES
 (1, 'Calacatta Floral Wallpaper', 'Elegant marble-inspired florals with soft, sophisticated details.', 8900, 3, 'bedroom bathroom', '2025-01-01 00:00:00'),
 (2, 'Linen Texture Wallpaper', 'A timeless, versatile texture for a refined and modern look.', 7500, 5, 'bedroom living', '2025-01-02 00:00:00'),
 (3, 'Green Botanical Wallpaper', 'Bring the beauty of nature indoors with lush botanical design.', 8200, 6, 'living bathroom', '2025-01-03 00:00:00'),
 (4, 'Modern Geometric Wallpaper', 'A bold, modern pattern that makes a statement.', 7900, 4, 'kids living', '2025-01-04 00:00:00');
INSERT IGNORE INTO product_categories (product_id, category_id) VALUES
 (1,2), (2,4), (3,1), (3,2), (4,1), (4,3);

-- These are demonstration data, never presented as genuine customer reviews.
INSERT IGNORE INTO ratings (id, product_id, score, is_sample) VALUES
 (1,1,5,TRUE), (2,1,4,TRUE), (3,2,5,TRUE), (4,2,5,TRUE),
 (5,2,4,TRUE), (6,3,5,TRUE), (7,3,4,TRUE), (8,4,4,TRUE);
