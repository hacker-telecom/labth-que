"""
Configuration Django pour le projet AUBE NOUVELLE ARCHIVES (labthèque).

Bibliothèque numérique des anciens sujets d'examens de l'Université
Aube Nouvelle (Burkina Faso).
"""
from pathlib import Path

import dj_database_url
from decouple import Csv, config

# Répertoire racine du projet
BASE_DIR = Path(__file__).resolve().parent.parent

# --- Sécurité ---------------------------------------------------------------
SECRET_KEY = config("SECRET_KEY", default="dev-insecure-key-a-changer")
DEBUG = config("DEBUG", default=False, cast=bool)
ALLOWED_HOSTS = config("ALLOWED_HOSTS", default="localhost,127.0.0.1", cast=Csv())

# --- Applications -----------------------------------------------------------
INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Applications du projet
    "comptes",
    "bibliotheque",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "labtheque.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "labtheque.wsgi.application"

# --- Base de données (PostgreSQL) ------------------------------------------
# Configurée via la variable d'environnement DATABASE_URL.
DATABASES = {
    "default": dj_database_url.config(
        default=config(
            "DATABASE_URL",
            default="postgres://labtheque:motdepasse@localhost:5432/labtheque",
        ),
        conn_max_age=600,
    )
}

# --- Modèle utilisateur personnalisé ---------------------------------------
AUTH_USER_MODEL = "comptes.Utilisateur"

# --- Validation des mots de passe ------------------------------------------
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --- Internationalisation --------------------------------------------------
LANGUAGE_CODE = "fr"
TIME_ZONE = "Africa/Ouagadougou"
USE_I18N = True
USE_TZ = True

# --- Fichiers statiques ----------------------------------------------------
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_STORAGE = "whitenoise.storage.CompressedManifestStaticFilesStorage"

# --- Fichiers médias (sujets PDF uploadés) ---------------------------------
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

# Taille maximale d'un fichier uploadé : 20 Mo
MAX_UPLOAD_SIZE_MB = 20

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
