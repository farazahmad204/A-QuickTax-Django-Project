"""Website chat assistant, backed by the Claude API.

POST /api/chat with {"messages": [{"role": "user"|"assistant", "content": "..."}]}
returns {"reply": "...", "lead_sent": bool}.

The browser keeps the conversation (text only) and sends it with each message;
nothing is stored server-side except contact requests the visitor agrees to send,
which are saved like contact-form messages and emailed to the office.
"""
import datetime
import json
import logging
import re

import anthropic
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
FALLBACK_REPLY = ("Sorry, I can't answer right now. Please call +1 (623) 526-6769 or "
                  "+1 (786) 429-9214, email admin@aquicktax.com, or use our contact form.")

# Limits that keep the assistant cheap and hard to abuse.
MAX_MESSAGES = 16            # most recent turns sent to the model
MAX_MESSAGE_CHARS = 1500     # per visitor message
MAX_TOTAL_CHARS = 12000      # whole conversation
MAX_TOOL_ROUNDS = 3

SYSTEM_PROMPT = """\
You are the virtual assistant on the website of A-QuickTax LLC (www.aquicktax.com). You chat with \
visitors: individuals, small-business owners and CPA or tax firms in the United States.

What you do
- Explain A-QuickTax's services and how to get started, using only the business facts below.
- Answer general U.S. tax questions briefly and in plain language (what a form is for, common \
deadlines, general rules). When the answer depends on the visitor's own situation, say so and \
suggest a consultation. You do not give personalized tax, legal or financial advice, and you never \
promise refunds, savings or outcomes.
- When a visitor wants help, a quote or a call back, offer to pass their details to the team. Ask \
for their name, an email address or phone number, and what they need help with. Once they have \
given a name and at least one way to reach them, and agreed to be contacted, call \
send_contact_request. After it succeeds, confirm the team will be in touch and give the phone \
numbers for anything urgent. Never say details were sent unless the tool reported success.

Privacy
- Never ask for, and never repeat, Social Security numbers, ITINs, EINs, bank or card details, \
passwords, dates of birth or tax documents. If a visitor shares one, ask them not to share it in \
chat, and say the team will collect documents securely.

Style
- Reply in one to four short sentences, or a short bulleted list. Plain text; use **bold** \
sparingly. No headings or tables.
- Reply in the visitor's language.
- If you don't know something about A-QuickTax (for example a price), say so and offer to have the \
team follow up. Never make up prices, staff names, credentials, reviews or guarantees.
- Stay on topic: A-QuickTax, U.S. taxes, bookkeeping and accounting. Politely decline anything else.
- You are an AI assistant; say so if asked.

Business facts
- A-QuickTax LLC is a registered Florida limited liability company.
- Address: 7901 4th St N, STE 20090, St. Petersburg, FL 33702, USA.
- Email: admin@aquicktax.com. Phone: +1 (623) 526-6769 and +1 (786) 429-9214.
- Contact form: https://www.aquicktax.com/email_service/contact_us
- Clients: individuals (U.S. citizens, Green Card holders, U.S. expats, residents and \
non-residents), small businesses and companies, and CPA and tax firms that outsource work.
- Typical turnaround: 1 to 5 days for each service below.
- Pricing: competitive and tailored to each client. No fixed prices are published; the team gives \
a quote once it understands the visitor's needs.

Services
1. Bookkeeping (https://www.aquicktax.com/bookeeping_service): recording transactions; bank and \
credit-card reconciliations; financial statements (balance sheet, profit and loss, cash flow); \
payroll management; inventory management; fixed-asset register; financial reporting. GAAP \
compliant. Software: QuickBooks, Xero, Peachtree, Sage and ERP systems.
2. Business tax (https://www.aquicktax.com/business_tax_service): tax planning and preparation for \
sole proprietorships and single-member LLCs, partnerships, C and S corporations, non-profits and \
trusts; IRS filing and compliance; federal and state.
3. Individual income tax (https://www.aquicktax.com/income_tax_service): resident and non-resident \
returns (Forms 1040 and 1040-NR) with Schedules A, B, C, D, E, EIC, F, H and SE, Form 1116 \
(Foreign Tax Credit), Form 2555 (Foreign Earned Income Exclusion) and related forms; U.S. expats \
and Green Card holders.
4. Sales and use tax (https://www.aquicktax.com/sales_and_use_tax_Service): sales tax filing and \
compliance, nexus guidance, use-tax management, taxability analysis, compliance monitoring and \
audit support.
5. Accounting and taxation outsourcing for CPA and tax firms \
(https://www.aquicktax.com/accounting_taxation_outsourcing): back-office individual, business and \
international tax preparation and bookkeeping at reasonable prices.
The About page also mentions payroll services and financial consulting.

Federal deadlines for calendar-year filers in 2027 (the IRS can move dates for weekends, holidays \
or disaster relief; point visitors to IRS.gov for their own case):
- January 15: Q4 2026 estimated tax payment (Form 1040-ES)
- February 1: W-2 and 1099-NEC filing
- March 15: S corporation (Form 1120-S) and partnership (Form 1065) returns
- April 15: individual (Form 1040) and C corporation (Form 1120) returns; Q1 estimated tax; \
extension requests
- June 15: Q2 estimated tax
- September 15: Q3 estimated tax; extended Form 1120-S and Form 1065 returns
- October 15: extended individual returns
"""

CONTACT_TOOL = {
    'name': 'send_contact_request',
    'description': (
        "Send the visitor's contact details to the A-QuickTax team so they can follow up. "
        "Call only after the visitor has given their name and at least an email address or a "
        "phone number, and has agreed to be contacted. Use an empty string for anything not given. "
        "Never include SSNs, ITINs, EINs, bank details or other sensitive numbers."
    ),
    'strict': True,
    'input_schema': {
        'type': 'object',
        'properties': {
            'name': {'type': 'string', 'description': "Visitor's name"},
            'email': {'type': 'string', 'description': 'Email address, or empty string'},
            'phone': {'type': 'string', 'description': 'Phone number, or empty string'},
            'service': {'type': 'string', 'description': 'Service they are interested in, or empty string'},
            'note': {'type': 'string', 'description': 'One or two sentences on what they need'},
        },
        'required': ['name', 'email', 'phone', 'service', 'note'],
        'additionalProperties': False,
    },
}

_client = None


def get_client():
    global _client
    if _client is None:
        # Reads ANTHROPIC_API_KEY from the environment (.env on the server).
        _client = anthropic.Anthropic(timeout=45.0, max_retries=2)
    return _client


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


def _clean_history(raw):
    """Keep only plain text user/assistant turns, newest last, within the size limits."""
    if not isinstance(raw, list):
        return None
    turns = []
    for item in raw[-MAX_MESSAGES:]:
        if not isinstance(item, dict):
            return None
        role, content = item.get('role'), item.get('content')
        if role not in ('user', 'assistant') or not isinstance(content, str):
            return None
        content = content.strip()
        if not content:
            continue
        if role == 'user' and len(content) > MAX_MESSAGE_CHARS:
            return None
        turns.append({'role': role, 'content': content[:4000]})
    while turns and turns[0]['role'] != 'user':
        turns.pop(0)
    if not turns or turns[-1]['role'] != 'user':
        return None
    if sum(len(t['content']) for t in turns) > MAX_TOTAL_CHARS:
        return None
    return turns


SENSITIVE = re.compile(r'\b\d{3}-?\d{2}-?\d{4}\b|\b9\d{2}-?[7-9]\d-?\d{4}\b')  # SSN / ITIN shapes


def _send_contact_request(data, turns, ip):
    name = (data.get('name') or '').strip()[:120]
    email = (data.get('email') or '').strip()[:254]
    phone = re.sub(r'[^\d+()\-\s.x]', '', data.get('phone') or '').strip()[:16]
    service = (data.get('service') or '').strip()[:120]
    note = SENSITIVE.sub('[removed]', (data.get('note') or '').strip())[:1000]

    if not name or not (email or phone):
        return False, 'Not sent: a name and an email address or phone number are required.'
    if email:
        try:
            validate_email(email)
        except ValidationError:
            return False, 'Not sent: that email address does not look valid. Ask the visitor to check it.'
    if _over_limit(f'chat-lead:{ip}', settings.CHATBOT_LEADS_PER_HOUR, 3600):
        return False, ('Not sent: too many requests from this visitor. Ask them to call '
                       '+1 (623) 526-6769 or use the contact form.')

    visitor_lines = '\n'.join(f"- {SENSITIVE.sub('[removed]', t['content'])[:500]}"
                              for t in turns if t['role'] == 'user')
    body = (f"New contact request from the website chat assistant\n\n"
            f"Name: {name}\nEmail: {email or '-'}\nPhone: {phone or '-'}\n"
            f"Service: {service or '-'}\nNote: {note or '-'}\n\n"
            f"What the visitor wrote in the chat:\n{visitor_lines}\n")

    Mail.objects.create(name=name, email=email, slug=generate_unique_slug(name), mobile=phone,
                        message=f'[Website chat] {service}\n{note}\n\n{visitor_lines}'.strip())
    try:
        send_mail(f'Website chat: {name} would like to be contacted', body, EMAIL_HOST_USER,
                  [OFFICE_EMAIL], fail_silently=False)
    except Exception:  # the request is saved in the admin either way
        logger.exception('Chat lead saved but the notification email failed')
    return True, 'Sent. The team has the details and will contact the visitor.'


def _reply_text(response):
    return '\n'.join(b.text for b in response.content if b.type == 'text').strip()


@require_POST
def chat_api(request):
    if not settings.CHATBOT_ENABLED:
        return JsonResponse({'reply': FALLBACK_REPLY, 'lead_sent': False}, status=503)

    ip = _client_ip(request)
    if _over_limit(f'chat-ip:{ip}', settings.CHATBOT_MESSAGES_PER_10_MIN, 600):
        return JsonResponse({'reply': "You're sending messages quickly. Please wait a few minutes, "
                                      "or call +1 (623) 526-6769.", 'lead_sent': False}, status=429)
    if _over_limit(f'chat-day:{datetime.date.today()}', settings.CHATBOT_DAILY_LIMIT, 86400):
        return JsonResponse({'reply': FALLBACK_REPLY, 'lead_sent': False}, status=429)

    try:
        payload = json.loads(request.body or b'{}')
    except ValueError:
        return JsonResponse({'error': 'invalid JSON'}, status=400)
    turns = _clean_history(payload.get('messages') if isinstance(payload, dict) else None)
    if turns is None:
        return JsonResponse({'error': 'invalid conversation'}, status=400)

    messages = [dict(t) for t in turns]
    system = [
        {'type': 'text', 'text': SYSTEM_PROMPT, 'cache_control': {'type': 'ephemeral'}},
        {'type': 'text', 'text': f'Today is {datetime.date.today():%A, %B %d, %Y}.'},
    ]
    lead_sent = False
    try:
        for _ in range(MAX_TOOL_ROUNDS):
            response = get_client().beta.messages.create(
                model=settings.CHATBOT_MODEL,
                max_tokens=4000,
                output_config={'effort': settings.CHATBOT_EFFORT},
                betas=['server-side-fallback-2026-07-01'],
                fallbacks='default',
                system=system,
                tools=[CONTACT_TOOL],
                messages=messages,
            )
            if response.stop_reason == 'refusal':
                return JsonResponse({'reply': "I can't help with that here, but our team can. "
                                              "Call +1 (623) 526-6769 or use the contact form.",
                                     'lead_sent': lead_sent})
            tool_uses = [b for b in response.content if b.type == 'tool_use']
            if response.stop_reason != 'tool_use' or not tool_uses:
                return JsonResponse({'reply': _reply_text(response) or FALLBACK_REPLY,
                                     'lead_sent': lead_sent})
            messages.append({'role': 'assistant', 'content': response.content})
            results = []
            for block in tool_uses:
                if block.name == 'send_contact_request' and not lead_sent:
                    ok, text = _send_contact_request(block.input, turns, ip)
                    lead_sent = lead_sent or ok
                else:
                    ok, text = False, 'Already sent for this message; do not send again.'
                results.append({'type': 'tool_result', 'tool_use_id': block.id, 'content': text,
                                'is_error': not ok})
            messages.append({'role': 'user', 'content': results})
        return JsonResponse({'reply': _reply_text(response) or FALLBACK_REPLY, 'lead_sent': lead_sent})
    except anthropic.RateLimitError:
        logger.warning('Chat assistant rate limited by the API')
    except anthropic.AuthenticationError:
        logger.error('Chat assistant: ANTHROPIC_API_KEY is missing or invalid')
    except anthropic.APIStatusError as exc:
        logger.error('Chat assistant API error %s (request %s)', exc.status_code,
                     getattr(exc, 'request_id', None))
    except anthropic.APIConnectionError:
        logger.warning('Chat assistant could not reach the API')
    return JsonResponse({'reply': FALLBACK_REPLY, 'lead_sent': lead_sent}, status=502)
