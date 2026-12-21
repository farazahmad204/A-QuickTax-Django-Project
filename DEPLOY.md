# Deploying A-QuickTax to the VPS

Stack: Ubuntu, nginx, gunicorn (systemd), PostgreSQL.
Replace the placeholders in `<angle brackets>`. Never commit real passwords or keys.

## 1. Back up first

```bash
cd <path-to-repo>
B=~/deploy-backup-$(date +%F-%H%M); mkdir -m 700 "$B"
cp .env M_Tax/M_Tax/settings.py /etc/nginx/sites-available/<site> "$B"/
cp -a <nginx-static-dir> "$B"/static
sudo -u postgres pg_dump <db-name> > "$B"/database.sql
git rev-parse HEAD > "$B"/commit.txt
```

## 2. Server `.env`

All server-specific settings live here, so `settings.py` needs no edits on the server:

```ini
DJANGO_SECRET_KEY=<keep the existing value>
DJANGO_DEBUG=False
DJANGO_ALLOWED_HOSTS=aquicktax.com,www.aquicktax.com
DJANGO_STATIC_ROOT=<nginx-static-dir>
SITE_URL=https://www.aquicktax.com
DB_NAME=<database>
DB_USER=<user>
DB_PASSWORD=<password>
DB_HOST=localhost
DB_PORT=5432
EMAIL_HOST_USER=<mailbox used to send>
EMAIL_HOST_PASSWORD=<mailbox password>
```

**`DB_NAME` must be set.** Without it the site uses a local SQLite file instead of PostgreSQL.
`DJANGO_STATIC_ROOT` must be the folder that nginx's `location /static/` points to, and nginx must be able
to read it (a folder under `/root` will not work).

## 3. Update the code

```bash
git checkout -- M_Tax/M_Tax/settings.py      # only after confirming .env has every value above
git pull --ff-only origin main
source <virtualenv>/bin/activate
pip install -r M_Tax/requirements.txt
cd M_Tax
python manage.py check
python manage.py shell -c "from django.db import connection; print(connection.vendor)"   # must print postgresql
python manage.py migrate --plan               # review, then run: python manage.py migrate
python manage.py collectstatic --noinput
sudo systemctl restart gunicorn
```

## 4. nginx (one-time)

In the HTTPS block, change `server_name` to `www.aquicktax.com` only, and add caching to `/static/`:

```nginx
location /static/ {
    alias <nginx-static-dir>/;
    expires 30d;
}
```

Add a separate block that sends the bare domain to www:

```nginx
server {
    listen 443 ssl;
    server_name aquicktax.com;
    ssl_certificate     <same as the www block>;
    ssl_certificate_key <same as the www block>;
    return 301 https://www.aquicktax.com$request_uri;
}
```

In `/etc/nginx/nginx.conf`, uncomment the `gzip_types` line. Then run `sudo nginx -t && sudo systemctl reload nginx`.

Static files are cached for 30 days, so give a changed image or stylesheet a new file name.

## 5. Check the live site

```bash
curl -I https://aquicktax.com/                          # 301 to https://www.aquicktax.com/
curl -I https://www.aquicktax.com/                      # 200
curl -s https://www.aquicktax.com/sitemap.xml
curl -I https://www.aquicktax.com/static/css/site.css   # 200 with Cache-Control
```

Then submit the contact form once and confirm that the message is saved and the email arrives.

## 6. Roll back

Check out the commit in `commit.txt`, restore the backed-up files, restart gunicorn and reload nginx.

## 7. Tell Google (one-time)

1. In [Search Console](https://search.google.com/search-console), verify the domain and submit `https://www.aquicktax.com/sitemap.xml`.
2. In [Google Business Profile](https://business.google.com), use the same name, address and phone as the website footer.
