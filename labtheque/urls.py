"""Configuration des URLs racine du projet labthèque."""
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import path

urlpatterns = [
    path("admin/", admin.site.urls),
]

# Servir les fichiers médias uploadés en développement
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# Personnalisation de l'en-tête de l'administration
admin.site.site_header = "AUBE NOUVELLE ARCHIVES — Administration"
admin.site.site_title = "Labthèque"
admin.site.index_title = "Gestion de la bibliothèque numérique"
