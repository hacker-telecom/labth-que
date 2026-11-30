"""Administration des utilisateurs."""
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import Utilisateur


@admin.register(Utilisateur)
class UtilisateurAdmin(UserAdmin):
    list_display = ("username", "email", "get_full_name", "role", "is_active")
    list_filter = ("role", "is_active", "is_staff")
    search_fields = ("username", "email", "first_name", "last_name")
    ordering = ("-date_inscription",)

    # Ajout des champs personnalisés aux formulaires de l'admin
    fieldsets = UserAdmin.fieldsets + (
        ("Informations labthèque", {"fields": ("role", "telephone")}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("Informations labthèque", {"fields": ("role", "telephone")}),
    )
