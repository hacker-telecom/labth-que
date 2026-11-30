#!/usr/bin/env python
"""Utilitaire en ligne de commande de Django pour les tâches d'administration."""
import os
import sys


def main():
    """Point d'entrée des commandes de gestion."""
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "labtheque.settings")
    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:
        raise ImportError(
            "Impossible d'importer Django. Vérifie qu'il est installé et "
            "disponible dans la variable d'environnement PYTHONPATH. As-tu "
            "oublié d'activer un environnement virtuel ?"
        ) from exc
    execute_from_command_line(sys.argv)


if __name__ == "__main__":
    main()
