# Deploying A-QuickTax to the Hostinger VPS

These steps update the live site (Ubuntu + nginx + gunicorn) after merging changes into `main`.
Replace the placeholders in `<angle brackets>` with your real paths and service names.

## 1. Check the server copy before pulling

```bash
cd <path-to-repo>            # e.g. /home/<user>/A-QuickTax-Django-Project
git status
```

- If `M_Tax/M_Tax/settings.py` shows as **modified**, the server has its own settings edits.
  Save a copy (`cp M_Tax/M_Tax/settings.py ~/settings.server.bak`), then `git checkout M_Tax/M_Tax/settings.py`.
  The new settings read everything server-specific from `.env` (step 2), so the edits should no longer be needed.
- The `venv/` folder is no longer tracked in git. If your server's virtualenv lives in `venv/` inside the repo,
  back it up first: `cp venv/pyvenv.cfg ~/pyvenv.cfg.bak`. If `git pull` removes it, restore it with
  `cp ~/pyvenv.cfg.bak venv/pyvenv.cfg`. Or recreate it: `python3 -m venv venv`.

## 2. Server `.env`

The `.env` file sits next to `manage.py` (`M_Tax/.env`) and is never committed. It must contain:

```ini
DJANGO_SECRET_KEY=<long random string>
DJANGO_DEBUG=False
DJANGO_ALLOWED_HOSTS=aquicktax.com,www.aquicktax.com
SITE_URL=https://www.aquicktax.com
EMAIL_HOST_USER=<mailbox used to send>
EMAIL_HOST_PASSWORD=<mailbox password>
```

To make a new secret key: `python3 -c "import secrets; print(secrets.token_urlsafe(50))"`

## 3. Pull and build

```bash
git pull origin main
source venv/bin/activate
pip install -r M_Tax/requirements.txt
cd M_Tax
python manage.py migrate
python manage.py collectstatic --noinput     # copies files into M_Tax/staticfiles/
python manage.py check --deploy
sudo systemctl restart <gunicorn-service-name>
```

## 4. nginx changes (one-time)

Edit your site file (usually `/etc/nginx/sites-available/<site>`):

```nginx
# Send aquicktax.com (no www) to the www address. This fixes today's "400 Bad Request".
server {
    listen 443 ssl;
    server_name aquicktax.com;
    ssl_certificate     <same cert path as the www block>;
    ssl_certificate_key <same key path as the www block>;
    return 301 https://www.aquicktax.com$request_uri;
}

server {
    listen 443 ssl;
    server_name www.aquicktax.com;
    # ... existing ssl lines ...

    # Serve static files directly from nginx with a 30-day browser cache
    location /static/ {
        alias <path-to-repo>/M_Tax/staticfiles/;
        expires 30d;
        add_header Cache-Control "public";
        access_log off;
    }

    location / {
        proxy_pass http://<gunicorn socket or 127.0.0.1:8000>;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

The certificate must cover `aquicktax.com` as well as `www.aquicktax.com`. If it doesn't:
`sudo certbot --nginx -d aquicktax.com -d www.aquicktax.com`

Enable gzip for CSS/JS/SVG (in `/etc/nginx/nginx.conf`, inside `http { }`):

```nginx
gzip on;
gzip_types text/css application/javascript image/svg+xml application/xml text/plain;
```

Apply:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

## 5. Check the live site

```bash
curl -I https://aquicktax.com/                 # expect 301 -> https://www.aquicktax.com/
curl -s https://www.aquicktax.com/robots.txt
curl -s https://www.aquicktax.com/sitemap.xml
curl -I https://www.aquicktax.com/static/css/site.css   # expect Cache-Control / Expires headers
curl -I https://www.aquicktax.com/does-not-exist        # expect 404
```

## 6. Tell Google (one-time)

1. **Google Search Console** (https://search.google.com/search-console): add the domain `aquicktax.com`, verify it with a DNS record at Hostinger, then go to *Sitemaps* and submit `https://www.aquicktax.com/sitemap.xml`.
2. **Google Business Profile** (https://business.google.com): create or claim "A-QuickTax LLC". Use exactly the same name, address and phone as the website footer.
3. Check the structured data at https://search.google.com/test/rich-results with `https://www.aquicktax.com/`.
