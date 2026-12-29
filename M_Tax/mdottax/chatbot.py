"""Call-back requests from the website FAQ chat (static/js/chat.js).

The chat itself answers from a fixed list of FAQs in the browser; no AI and no API keys.
The only server part is this endpoint:

POST /api/callback with JSON {"name", "email", "phone", "service", "note", "website"}
returns {"ok": bool, "message": "..."}.

A request is saved like a contact-form message (Mail) and emailed to the office.
"website" is a honeypot field that people never see; bots that fill it in are ignored.
"""
import datetime
import json
import logging
import re

from django.conf import settings
from django.core.cache import caches
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.http import JsonResponse
from django.views.decorators.http import require_POST

from email_service.models import Mail
from email_service.views import EMAIL_HOST_USER, generate_unique_slug

logger = logging.getLogger(__name__)

OFFICE_EMAIL = 'Admin@aquicktax.com'
CALL_US = 'Please call +1 (623) 526-6769 or email admin@aquicktax.com instead.'
SENSITIVE = re.compile(r'\b\d{3}-?\d{2}-?\d{4}\b|\b9\d{2}-?[7-9]\d-?\d{4}\b')  # SSN / ITIN shapes


def _client_ip(request):
    # nginx appends the real address as the last X-Forwarded-For entry.
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if forwarded:
        return forwarded.split(',')[-1].strip()
    return request.META.get('REMOTE_ADDR', 'unknown')


def _over_limit(key, limit, seconds):
    cache = caches['chat']
    count = cache.get(key, 0)
    if count >= limit:
        return True
    cache.set(key, count + 1, seconds)
    return False


def _field(data, key, limit):
    value = data.get(key)
    return value.strip()[:limit] if isinstance(value, str) else ''


def _fail(message, status=400):
    return JsonResponse({'ok': False, 'message': message}, status=status)


@require_POST
def callback_api(request):
    try:
        data = json.loads(request.body or b'{}')
    except ValueError:
        return _fail('Something went wrong. ' + CALL_US)
    if not isinstance(data, dict):
        return _fail('Something went wrong. ' + CALL_US)

    name = _field(data, 'name', 120)
    email = _field(data, 'email', 254)
    phone = re.sub(r'[^\d+()\-\s.x]', '', _field(data, 'phone', 40)).strip()
    service = _field(data, 'service', 120)
    note = SENSITIVE.sub('[removed]', _field(data, 'note', 1000))

    if _field(data, 'website', 200):  # honeypot: pretend it worked
        return JsonResponse({'ok': True, 'message': 'Thanks!'})
    if not name:
        return _fail('Please enter your name.')
    if not (email or phone):
        return _fail('Please enter an email address or a phone number so we can reach you.')
    if email:
        try:
            validate_email(email)
        except ValidationError:
            return _fail("That email address doesn't look right. Please check it.")
    if phone and len(re.sub(r'\D', '', phone)) < 7:
        return _fail('That phone number looks too short. Please check it.')

    ip = _client_ip(request)
    if (_over_limit(f'callback-ip:{ip}', settings.CALLBACKS_PER_HOUR, 3600)
            or _over_limit(f'callback-day:{datetime.date.today()}', settings.CALLBACKS_PER_DAY, 86400)):
        return _fail("We've received several requests from you already. " + CALL_US, status=429)

    # Mail.mobile holds 16 characters, so store digits only there; the message keeps it as typed.
    Mail.objects.create(name=name, email=email, slug=generate_unique_slug(name),
                        mobile=re.sub(r'[^\d+]', '', phone)[:16],
                        message=f'[Website chat call-back] {service}\nPhone: {phone or "-"}\n{note}'.strip())
    body = (f"New call-back request from the website chat\n\n"
            f"Name: {name}\nEmail: {email or '-'}\nPhone: {phone or '-'}\n"
            f"Service: {service or '-'}\nNote: {note or '-'}\n")
    try:
        send_mail(f'Website call-back request: {name}', body, EMAIL_HOST_USER, [OFFICE_EMAIL],
                  fail_silently=False)
    except Exception:  # the request is saved in the admin either way
        logger.exception('Call-back request saved but the notification email failed')

    first = name.split()[0]
    return JsonResponse({'ok': True, 'message': f"Thanks, {first}! Our team will be in touch soon. "
                                                f"For anything urgent, call +1 (623) 526-6769."})
