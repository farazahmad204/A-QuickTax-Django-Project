from urllib.parse import urlsplit

from django.conf import settings
from django.contrib.sitemaps import Sitemap
from django.urls import reverse


class StaticPageSitemap(Sitemap):
    """Lists the public marketing pages for search engines."""

    # (url name, priority, change frequency)
    pages = [
        ('home', 1.0, 'weekly'),
        ('bookeeping_service', 0.9, 'monthly'),
        ('business_tax_service', 0.9, 'monthly'),
        ('income_tax_service', 0.9, 'monthly'),
        ('sales_and_use_tax_Service', 0.9, 'monthly'),
        ('accounting_taxation_outsourcing', 0.9, 'monthly'),
        ('about_us', 0.7, 'monthly'),
        ('contact_us', 0.7, 'yearly'),
    ]

    def items(self):
        return self.pages

    def location(self, item):
        return reverse(item[0])

    def priority(self, item):
        return item[1]

    def changefreq(self, item):
        return item[2]

    def get_urls(self, page=1, site=None, protocol=None):
        # Always emit the canonical https://www. address, whatever host the request used.
        parts = urlsplit(settings.SITE_URL)

        class _Site:
            domain = parts.netloc
            name = parts.netloc

        return super().get_urls(page=page, site=_Site(), protocol=parts.scheme)
