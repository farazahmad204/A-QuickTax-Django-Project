"""Tests for the FAQ chat's call-back endpoint and the widget markup."""
import json

from django.core import mail
from django.core.cache import caches
from django.test import TestCase, override_settings

from email_service.models import Mail

URL = '/api/callback'


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class CallbackTests(TestCase):
    def setUp(self):
        caches['chat'].clear()

    def post(self, data, ip='203.0.113.5', raw=None):
        body = raw if raw is not None else json.dumps(data)
        return self.client.post(URL, body, content_type='application/json', HTTP_X_FORWARDED_FOR=ip)

    def test_request_saved_and_emailed(self):
        res = self.post({'name': 'Jane Doe', 'email': 'jane@example.com', 'phone': '',
                         'service': 'Business tax', 'note': 'LLC return, my SSN is 123-45-6789'})
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()['ok'])
        self.assertIn('Jane', res.json()['message'])
        saved = Mail.objects.get()
        self.assertEqual((saved.name, saved.email), ('Jane Doe', 'jane@example.com'))
        self.assertNotIn('123-45-6789', saved.message)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['Admin@aquicktax.com'])
        self.assertIn('Business tax', mail.outbox[0].body)
        self.assertNotIn('123-45-6789', mail.outbox[0].body)

    def test_phone_only_is_enough(self):
        res = self.post({'name': 'Sam', 'phone': '+1 (555) 010-2030'})
        self.assertTrue(res.json()['ok'])
        saved = Mail.objects.get()
        self.assertEqual(saved.mobile, '+15550102030')
        self.assertIn('+1 (555) 010-2030', saved.message)
        self.assertIn('+1 (555) 010-2030', mail.outbox[0].body)

    def test_invalid_input_rejected(self):
        cases = [
            ({'name': '', 'email': 'a@example.com'}, 'name'),
            ({'name': 'Sam'}, 'email address or a phone'),
            ({'name': 'Sam', 'email': 'not-an-email'}, 'email'),
            ({'name': 'Sam', 'phone': '12'}, 'phone'),
            ({'name': 123, 'email': 'a@example.com'}, 'name'),
        ]
        for data, word in cases:
            res = self.post(data)
            self.assertEqual(res.status_code, 400, data)
            self.assertIn(word, res.json()['message'])
        self.assertEqual(self.post(None, raw='not json').status_code, 400)
        self.assertEqual(self.post(None, raw='[1, 2]').status_code, 400)
        self.assertEqual(Mail.objects.count(), 0)
        self.assertEqual(len(mail.outbox), 0)

    def test_honeypot_ignored_silently(self):
        res = self.post({'name': 'Bot', 'email': 'bot@example.com', 'website': 'http://spam.example'})
        self.assertTrue(res.json()['ok'])
        self.assertEqual(Mail.objects.count(), 0)
        self.assertEqual(len(mail.outbox), 0)

    @override_settings(CALLBACKS_PER_HOUR=2)
    def test_rate_limited_per_visitor(self):
        data = {'name': 'Sam', 'email': 'sam@example.com'}
        codes = [self.post(data).status_code for _ in range(3)]
        self.assertEqual(codes, [200, 200, 429])
        self.assertEqual(self.post(data, ip='198.51.100.7').status_code, 200)
        self.assertEqual(Mail.objects.count(), 3)

    def test_get_not_allowed(self):
        self.assertEqual(self.client.get(URL).status_code, 405)

    def test_widget_on_pages_without_whatsapp(self):
        html = self.client.get('/').content.decode()
        self.assertIn('class="aq-chat"', html)
        self.assertIn('data-endpoint="/api/callback"', html)
        self.assertNotIn('wa.me', html)
        self.assertNotIn('AI assistant', html)
