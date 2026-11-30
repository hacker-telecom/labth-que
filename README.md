# AUBE NOUVELLE ARCHIVES (labthèque)

Bibliothèque numérique des anciens sujets d'examens, devoirs, TP, TD et
corrigés de l'**Université Aube Nouvelle** (Burkina Faso).

Projet construit par phases, avec intégration d'IA prévue dans les phases
ultérieures.

## Stack technique

- **Django 5** (Python)
- **PostgreSQL**
- WhiteNoise (fichiers statiques), Gunicorn (production)

## Phase 1 — Fondations (actuelle)

Cette première phase pose les bases du projet :

- Structure du projet Django et configuration par variables d'environnement
- Modèle utilisateur personnalisé avec rôles (étudiant, contributeur,
  modérateur, administrateur)
- Modèles de données du cœur de la bibliothèque :
  - **Filière** → **Niveau** → **Matière** → **Document**
  - Un document est un sujet (devoir, examen, TP, TD) ou un corrigé,
    avec année académique, session, fichier PDF et modération (validation)
- Interface d'administration Django pour gérer tout le contenu

## Installation locale

### 1. Prérequis

- Python 3.11+
- PostgreSQL 14+

### 2. Environnement virtuel et dépendances

```bash
python -m venv venv
source venv/bin/activate      # Windows : venv\Scripts\activate
pip install -r requirements.txt
```

### 3. Variables d'environnement

```bash
cp .env.example .env
```

Puis éditer `.env` pour renseigner `SECRET_KEY` et `DATABASE_URL`
(la connexion à ta base PostgreSQL).

### 4. Base de données

```bash
python manage.py migrate
python manage.py createsuperuser
```

### 5. Lancer le serveur

```bash
python manage.py runserver
```

L'administration est accessible sur http://127.0.0.1:8000/admin/

## Structure du projet

```
labtheque/        Configuration du projet (settings, urls, wsgi, asgi)
comptes/          Application : utilisateurs et rôles
bibliotheque/     Application : filières, niveaux, matières, documents
manage.py         Utilitaire de gestion Django
requirements.txt  Dépendances Python
.env.example      Modèle de configuration
```

## Suite

Les phases suivantes ajouteront : interface publique de consultation,
recherche et filtres, dépôt de documents par les contributeurs, moteur de
recherche, et les fonctionnalités d'IA (résumés, recherche sémantique, etc.).
