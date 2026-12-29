"""
URL configuration for M_Tax project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.0/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path, include

from django.conf import settings
from django.conf.urls.static import static
from django.contrib.sitemaps.views import sitemap
from django.views.decorators.cache import cache_page

from mdottax.sitemaps import StaticPageSitemap
from mdottax.views import robots_txt
from mdottax.chatbot import callback_api




urlpatterns = [
    path('admin/', admin.site.urls),

    path('robots.txt', robots_txt, name='robots_txt'),
    path('api/callback', callback_api, name='callback_api'),
    path('sitemap.xml', cache_page(86400)(sitemap), {'sitemaps': {'pages': StaticPageSitemap}},
         name='django.contrib.sitemaps.views.sitemap'),
    
    path('',include('mdottax.urls')),
    
    
    path('email_service/',include('email_service.urls')),
]


urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

handler404 = 'mdottax.views.page_not_found'
