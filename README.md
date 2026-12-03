# Dream Walls Studio

A PHP and MySQL wallpaper storefront with a custom shopping cart, server-rendered product catalog, and sandbox payment integrations. The existing Dream Walls design is preserved.

## Run locally with XAMPP on Windows

This project requires PHP 8.1 or later with PDO MySQL, cURL and mbstring, and MySQL or MariaDB. XAMPP provides these components. Start **MySQL** in the XAMPP control panel. The commands below assume XAMPP is installed at `C:\xampp` and that the local MySQL `root` account has no password, as in a default XAMPP installation.

1. Open PowerShell in this project folder.
2. Create the database and load the example catalog (only needed once):

   ```powershell
   Get-Content -Raw -Encoding utf8 schema.sql | & 'C:\xampp\mysql\bin\mysql.exe' --protocol=tcp --host=127.0.0.1 --user=root --default-character-set=utf8mb4
   ```

   The schema uses `CREATE TABLE IF NOT EXISTS` and `INSERT IGNORE` so a second import does not intentionally erase existing data. Review it first if you already have a database named `dreamwalls`. If your MySQL account uses a password or different settings, configure `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` in the PHP server environment and use the corresponding credentials when importing. Do not commit passwords or share them in chat.

3. In the same PowerShell window, start PHP:

   ```powershell
   & 'C:\xampp\php\php.exe' -d "session.save_path=$env:TEMP" -S localhost:8000 -t . router.php
   ```

4. Open [http://localhost:8000](http://localhost:8000). Keep the PowerShell window open; press Ctrl+C to stop the PHP server. The database service must also be running whenever the storefront is used.

Opening `index.html` directly cannot run PHP or access the database. The previous Node server and archived HTML are retained only as an earlier prototype; use `index.php` for the current store.

## Assignment features

- Products, categories, prices and example ratings are stored in MySQL; PHP renders the catalog and category navigation from database queries. New Arrivals shows the four most recently added products. Popular Products uses ratings; seeded example ratings are labeled as such.
- Search filters the catalog and suggests database product and category names. Category/room filters and an enlarged product image view are available on the homepage.
- Product names link to individual detail pages with clean URLs such as `/product/calacatta-floral-wallpaper-1`. Apache hosting needs `mod_rewrite` and permission to use the included `.htaccess`. PHP's development server uses `router.php`.
- The custom cart persists in browser storage. On checkout, the server validates item IDs and quantities and recalculates prices from MySQL. Order requests, newsletter sign-ups and sample requests are stored in database tables.
- PayPal Orders v2 and Authorize.Net Accept Hosted are implemented in **sandbox mode only**. Provider keys are supplied through environment variables. See [PAYMENTS.md](PAYMENTS.md) for credentials, setup, testing, and the Authorize.Net receipt verification step.

## Payment and data limitations

Payment providers have not been tested end to end without sandbox credentials. No real payment or fulfillment is configured. A browser return alone does not mark a payment as successful; a provider response must be verified. This local course project lacks production hosting, automated payment reconciliation, real inventory, and email delivery. Never enter real card details in this demonstration. The sample catalog and ratings are illustrative.

## Checks

The provider response verification fixtures can be run without credentials:

```powershell
& 'C:\xampp\php\php.exe' tests/payment-verification.php
```

For a full payment test, use sandbox accounts as described in `PAYMENTS.md`. To verify the dynamic catalog, add or change a product in MySQL and reload the page; PHP renders the updated data.

