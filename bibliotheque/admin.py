"""Administration de la bibliothèque numérique."""
from django.contrib import admin

from .models import Document, Filiere, Matiere, Niveau


@admin.register(Filiere)
class FiliereAdmin(admin.ModelAdmin):
    list_display = ("nom", "sigle")
    search_fields = ("nom", "sigle")
    prepopulated_fields = {"slug": ("nom",)}


@admin.register(Niveau)
class NiveauAdmin(admin.ModelAdmin):
    list_display = ("nom", "ordre")
    ordering = ("ordre",)


@admin.register(Matiere)
class MatiereAdmin(admin.ModelAdmin):
    list_display = ("nom", "code", "filiere", "niveau", "credits")
    list_filter = ("filiere", "niveau")
    search_fields = ("nom", "code")
    autocomplete_fields = ("filiere",)


@admin.register(Document)
class DocumentAdmin(admin.ModelAdmin):
    list_display = (
        "titre",
        "type_document",
        "matiere",
        "annee_academique",
        "est_valide",
        "nombre_telechargements",
        "date_ajout",
    )
    list_filter = ("type_document", "session", "est_valide", "annee_academique")
    search_fields = ("titre", "description", "matiere__nom")
    list_editable = ("est_valide",)
    date_hierarchy = "date_ajout"
    readonly_fields = ("nombre_telechargements", "date_ajout", "date_modification")
    autocomplete_fields = ("matiere", "sujet_associe")

    actions = ["valider_documents", "invalider_documents"]

    @admin.action(description="Valider les documents sélectionnés")
    def valider_documents(self, request, queryset):
        nb = queryset.update(est_valide=True)
        self.message_user(request, f"{nb} document(s) validé(s).")

    @admin.action(description="Invalider les documents sélectionnés")
    def invalider_documents(self, request, queryset):
        nb = queryset.update(est_valide=False)
        self.message_user(request, f"{nb} document(s) invalidé(s).")
