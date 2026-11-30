"""Modèle utilisateur personnalisé pour la labthèque."""
from django.contrib.auth.models import AbstractUser
from django.db import models


class Utilisateur(AbstractUser):
    """Utilisateur de la plateforme avec un rôle déterminant ses droits.

    On étend AbstractUser pour conserver toute l'authentification Django
    (mot de passe, sessions, permissions) tout en ajoutant les champs
    propres à AUBE NOUVELLE ARCHIVES.
    """

    class Role(models.TextChoices):
        ETUDIANT = "etudiant", "Étudiant"
        CONTRIBUTEUR = "contributeur", "Contributeur"
        MODERATEUR = "moderateur", "Modérateur"
        ADMINISTRATEUR = "administrateur", "Administrateur"

    role = models.CharField(
        "rôle",
        max_length=20,
        choices=Role.choices,
        default=Role.ETUDIANT,
        help_text="Détermine les droits de l'utilisateur sur la plateforme.",
    )
    telephone = models.CharField("téléphone", max_length=20, blank=True)
    date_inscription = models.DateTimeField("date d'inscription", auto_now_add=True)

    class Meta:
        verbose_name = "utilisateur"
        verbose_name_plural = "utilisateurs"
        ordering = ["-date_inscription"]

    def __str__(self):
        nom_complet = self.get_full_name()
        return nom_complet or self.username

    @property
    def peut_contribuer(self):
        """Vrai si l'utilisateur peut déposer des documents."""
        return self.role in {
            self.Role.CONTRIBUTEUR,
            self.Role.MODERATEUR,
            self.Role.ADMINISTRATEUR,
        }

    @property
    def peut_moderer(self):
        """Vrai si l'utilisateur peut valider/rejeter des documents."""
        return self.role in {self.Role.MODERATEUR, self.Role.ADMINISTRATEUR}
