# MasterMoney domain

The primary address is `https://master-money-save.com`. Point the `@` and `www` A records to the application server, serve HTTP ACME challenges from `/var/www/money-save-pro.ru`, then issue a certificate covering both names before enabling `master-money-save.nginx.conf`.

The new virtual host proxies the existing application. Keep the database, volumes and signing keys. Set the existing deployment's `CLIENT_ORIGIN` to `https://master-money-save.com`. HTTPS requests to `www` redirect to the primary address.

Keep `money-save-pro.ru` serving the same application and download directory during the transition. Older Android versions restrict navigation to their configured host and still check that host for updates. A blanket redirect would prevent those versions from opening the app. Publish each signed APK on both hosts before atomically replacing the shared `android.json` feed.

Android 0.7.0 migrates only the previous official server address. Custom HTTPS servers and USB connections retain their addresses. Both official domains share the existing bank queue account namespace. Users sign in on the new domain with their existing accounts; browser cookies stay scoped to their original host.
