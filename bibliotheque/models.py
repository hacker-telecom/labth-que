"""Modèles de données du cœur de la labthèque.

Hiérarchie académique : Filière → Niveau → Matière → Document.
Un Document est un sujet (devoir, examen, TP, TD) ou son corrigé.
"""
from django.conf import settings
from django.core.validators import FileExtensionValidator
from django.db import models
from django.utils.text import slugify


class Filiere(models.Model):
    """Filière d'études (ex. Informatique, Gestion, Droit)."""

    nom = models.CharField("nom", max_length=150, unique=True)
    sigle = models.CharField("sigle", max_length=20, blank=True)
    slug = models.SlugField("slug", max_length=170, unique=True, blank=True)
    description = models.TextField("description", blank=True)

    class Meta:
        verbose_name = "filière"
        verbose_name_plural = "filières"
        ordering = ["nom"]

    def __str__(self):
        return self.nom

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.nom)
        super().save(*args, **kwargs)


class Niveau(models.Model):
    """Niveau d'études (ex. L1, L2, L3, M1, M2)."""

    nom = models.CharField("nom", max_length=50, unique=True)
    ordre = models.PositiveSmallIntegerField(
        "ordre d'affichage",
        default=0,
        help_text="Permet de trier les niveaux (ex. L1=1, L2=2…).",
    )

    class Meta:
        verbose_name = "niveau"
        verbose_name_plural = "niveaux"
        ordering = ["ordre", "nom"]

    def __str__(self):
        return self.nom


class Matiere(models.Model):
    """Matière/cours rattaché à une filière et un niveau."""

    nom = models.CharField("nom", max_length=200)
    code = models.CharField("code", max_length=30, blank=True)
    filiere = models.ForeignKey(
        Filiere,
        on_delete=models.CASCADE,
        related_name="matieres",
        verbose_name="filière",
    )
    niveau = models.ForeignKey(
        Niveau,
        on_delete=models.CASCADE,
        related_name="matieres",
        verbose_name="niveau",
    )
    credits = models.PositiveSmallIntegerField("crédits", null=True, blank=True)

    class Meta:
        verbose_name = "matière"
        verbose_name_plural = "matières"
        ordering = ["filiere", "niveau", "nom"]
        # Une même matière ne doit pas être dupliquée pour une filière+niveau
        constraints = [
            models.UniqueConstraint(
                fields=["nom", "filiere", "niveau"],
                name="matiere_unique_par_filiere_niveau",
            )
        ]

    def __str__(self):
        return f"{self.nom} ({self.filiere.sigle or self.filiere.nom} – {self.niveau})"


def chemin_document(instance, nom_fichier):
    """Range les fichiers par année académique puis filière."""
    filiere = slugify(instance.matiere.filiere.nom) if instance.matiere_id else "divers"
    annee = instance.annee_academique or "sans-annee"
    return f"documents/{annee}/{filiere}/{nom_fichier}"


class Document(models.Model):
    """Un document de la bibliothèque : sujet ou corrigé."""

    class TypeDocument(models.TextChoices):
        DEVOIR = "devoir", "Devoir"
        EXAMEN = "examen", "Examen"
        TP = "tp", "Travaux pratiques (TP)"
        TD = "td", "Travaux dirigés (TD)"
        CORRIGE = "corrige", "Corrigé"

    class Session(models.TextChoices):
        NORMALE = "normale", "Session normale"
        RATTRAPAGE = "rattrapage", "Session de rattrapage"
        NON_PRECISEE = "non_precisee", "Non précisée"

    titre = models.CharField("titre", max_length=255)
    matiere = models.ForeignKey(
        Matiere,
        on_delete=models.CASCADE,
        related_name="documents",
        verbose_name="matière",
    )
    type_document = models.CharField(
        "type de document",
        max_length=20,
        choices=TypeDocument.choices,
        default=TypeDocument.EXAMEN,
    )
    annee_academique = models.CharField(
        "année académique",
        max_length=20,
        blank=True,
        help_text="Ex. 2024-2025",
    )
    session = models.CharField(
        "session",
        max_length=20,
        choices=Session.choices,
        default=Session.NON_PRECISEE,
    )
    fichier = models.FileField(
        "fichier",
        upload_to=chemin_document,
        validators=[FileExtensionValidator(allowed_extensions=["pdf"])],
        help_text="Fichier PDF du sujet ou du corrigé.",
    )
    description = models.TextField("description", blank=True)

    # Lie un corrigé au sujet correspondant (optionnel)
    sujet_associe = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="corriges",
        verbose_name="sujet associé",
        help_text="Pour un corrigé : le sujet qu'il corrige.",
    )

    ajoute_par = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="documents_ajoutes",
        verbose_name="ajouté par",
    )
    est_valide = models.BooleanField(
        "validé",
        default=False,
        help_text="Un document n'est visible publiquement qu'une fois validé.",
    )
    nombre_telechargements = models.PositiveIntegerField(
        "nombre de téléchargements", default=0
    )
    date_ajout = models.DateTimeField("date d'ajout", auto_now_add=True)
    date_modification = models.DateTimeField("dernière modification", auto_now=True)

    class Meta:
        verbose_name = "document"
        verbose_name_plural = "documents"
        ordering = ["-date_ajout"]
        indexes = [
            models.Index(fields=["type_document"]),
            models.Index(fields=["annee_academique"]),
            models.Index(fields=["est_valide"]),
        ]

    def __str__(self):
        return f"{self.titre} — {self.get_type_document_display()}"
