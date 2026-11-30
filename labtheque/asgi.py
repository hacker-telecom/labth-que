"""Configuration ASGI pour le projet labthèque."""
import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "labtheque.settings")

application = get_asgi_application()
