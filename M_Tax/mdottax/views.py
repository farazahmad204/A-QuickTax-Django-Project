from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import render
from django.views.decorators.cache import cache_control
from django.views.decorators.http import require_GET


# SEO title and meta description for each page (title ~60 chars, description ~150 chars).
PAGES = {
    'home': {
        'template': 'home.html',
        'page_title': 'Tax Preparation, Bookkeeping & Accounting Services | A-QuickTax',
        'page_description': 'Tax preparation, bookkeeping, business and sales tax services, and accounting '
                            'outsourcing for individuals, small businesses and CPA firms across the USA.',
    },
    'about_us': {
        'template': 'about_us.html',
        'page_title': 'About A-QuickTax LLC | Florida Tax & Bookkeeping Firm',
        'page_description': 'Meet A-QuickTax LLC, a Florida firm helping small businesses, individuals and CPA firms '
                            'with accurate bookkeeping, tax preparation and accounting support.',
    },
    'bookeeping_service': {
        'template': 'bookeeping_service.html',
        'page_title': 'Bookkeeping Services for Small Businesses | A-QuickTax',
        'page_description': 'Accurate, GAAP-compliant bookkeeping for start-ups and small businesses: monthly '
                            'reconciliations, financial statements and payroll support at fair prices.',
    },
    'business_tax_service': {
        'template': 'business_tax_service.html',
        'page_title': 'Business Tax Preparation for LLCs & Corporations | A-QuickTax',
        'page_description': 'Business tax planning and preparation for LLCs, S-Corps, C-Corps, partnerships and '
                            'non-profits. Stay compliant and keep more of what you earn with A-QuickTax.',
    },
    'income_tax_service': {
        'template': 'income_tax_service.html',
        'page_title': 'Individual Income Tax Preparation & Filing | A-QuickTax',
        'page_description': 'Professional federal and state income tax preparation for U.S. citizens, residents and '
                            'expats. Maximize your refund and file on time with A-QuickTax.',
    },
    'sales_and_use_tax_Service': {
        'template': 'salestax.html',
        'page_title': 'Sales and Use Tax Compliance Services | A-QuickTax',
        'page_description': 'Sales and use tax services from taxability analysis and registration to multi-state '
                            'filing and compliance for U.S. businesses and online sellers.',
    },
    'accounting_taxation_outsourcing': {
        'template': 'accounting_taxation_outsourcing.html',
        'page_title': 'Accounting & Tax Outsourcing for CPA Firms | A-QuickTax',
        'page_description': 'Outsource tax preparation and bookkeeping to A-QuickTax. Reliable, affordable support '
                            'for U.S. CPA and tax firms during busy season and year-round.',
    },
    'business_formation_and_ITIN': {
        'template': 'business_formation_and_ITIN.html',
        'page_title': 'Business Formation & ITIN Services | A-QuickTax',
        'page_description': 'Help forming a U.S. LLC or corporation and applying for an ITIN, for entrepreneurs, '
                            'start-ups and foreign nationals.',
        # Not linked from the menu, so keep it out of search results for now.
        'meta_robots': 'noindex, follow',
    },
    'error': {
        'template': 'error.html',
        'page_title': 'Error | A-QuickTax',
        'page_description': '',
        'meta_robots': 'noindex, nofollow',
    },
}


def _page(request, name):
    context = dict(PAGES[name])
    template = 'mdottax/pages/' + context.pop('template')
    return render(request, template, context)


def home(request):
    return _page(request, 'home')


def about_us(request):
    return _page(request, 'about_us')


def bookeeping_service(request):
    return _page(request, 'bookeeping_service')


def business_tax_service(request):
    return _page(request, 'business_tax_service')


def income_tax_service(request):
    return _page(request, 'income_tax_service')


def salestax(request):
    return _page(request, 'sales_and_use_tax_Service')


def accounting_taxation_outsourcing(request):
    return _page(request, 'accounting_taxation_outsourcing')


def business_formation_and_ITIN(request):
    return _page(request, 'business_formation_and_ITIN')


def error(request):
    return _page(request, 'error')


@require_GET
@cache_control(max_age=86400, public=True)
def robots_txt(request):
    lines = [
        'User-agent: *',
        'Disallow: /admin/',
        'Disallow: /error',
        'Disallow: /api/',
        '',
        f'Sitemap: {settings.SITE_URL}/sitemap.xml',
    ]
    return HttpResponse('\n'.join(lines) + '\n', content_type='text/plain')


def page_not_found(request, exception):
    return render(request, 'mdottax/pages/404.html', {
        'page_title': 'Page Not Found | A-QuickTax',
        'page_description': '',
        'meta_robots': 'noindex, follow',
    }, status=404)
