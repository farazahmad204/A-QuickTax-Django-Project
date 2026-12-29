from django.conf import settings


def seo(request):
    """Expose the canonical URL of the current page to every template."""
    return {
        'SITE_URL': settings.SITE_URL,
        'canonical_url': settings.SITE_URL + request.path,
        'CHATBOT_ENABLED': settings.CHATBOT_ENABLED,
    }
