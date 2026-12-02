# Mettre AUBE NOUVELLE ARCHIVES en ligne pour des tests

Ce dossier fait tourner l'application complète sur un ordinateur, et donne un
**lien public en https** à partager avec les testeurs (étudiants, enseignants,
administration). Il n'y a ni serveur à louer, ni nom de domaine à acheter.

**À savoir avant de commencer :**
- Le lien fonctionne tant que l'ordinateur et Docker Desktop restent allumés et
  connectés à internet. Il ressemble à `https://mots-au-hasard.trycloudflare.com`.
- **Le lien change à chaque lancement.** Les données (comptes, sujets déposés),
  elles, sont conservées d'un lancement à l'autre.
- C'est une installation **de test** : pour une mise en service officielle, il
  faudra un serveur permanent et un nom de domaine. C'est la phase 11 du projet.

## Ce qu'il faut

- Un ordinateur sous Windows 10 ou 11 (ou macOS, ou Linux), avec **8 Go de
  mémoire au moins** et **15 Go d'espace disque libre**.
- **Docker Desktop** : https://www.docker.com/products/docker-desktop/ .
  Installez-le, redémarrez si demandé, puis ouvrez-le une fois et attendez
  que l'indicateur en bas à gauche dise que le moteur Docker tourne.
- Une connexion internet. Le premier lancement télécharge environ 3 Go
  (images de base, outils de lecture des scans, signatures de l'antivirus).

## Lancer

**Windows :** dans le dossier du projet, ouvrez `deploy`, puis double-cliquez sur
**`lancer-test.cmd`**.

**macOS ou Linux :** dans un terminal, à la racine du projet :

```bash
bash deploy/lancer-test.sh
```

Le script fait tout, en quatre étapes affichées à l'écran :

1. Il construit l'application. La première fois, comptez de 10 à 30 minutes ;
   les fois suivantes, quelques secondes.
2. Il ouvre le lien public.
3. Il démarre les services : base de données, stockage des fichiers,
   antivirus, API, traitement des documents et portail.
4. Il crée le compte administrateur.

À la fin, il affiche le cadre suivant et ouvre le lien dans le navigateur :

```
  Lien à partager : https://….trycloudflare.com
  Administration  : https://….trycloudflare.com/admin
    adresse       : admin@aube-archives.test
    mot de passe  : (20 caractères aléatoires)
```

Le mot de passe est aussi écrit dans `deploy/.env` (ligne `ADMIN_PASSWORD`).
Ce fichier contient tous les mots de passe de **cette** installation : ne le
partagez pas.

## Premiers pas après le lancement

1. Ouvrez le lien d'administration et connectez-vous.
2. **Structure universitaire** : créez les établissements, les filières, les
   niveaux, les semestres et les matières, puis rattachez chaque matière à ses
   filières et semestres. Rien n'est créé à l'avance : la structure est la
   vôtre, pas une liste inventée.
3. **Sujets** → **Déposer un sujet** : PDF, Word ou photo. La fiche du sujet
   montre l'analyse antivirus puis la lecture du texte, et le sujet est publié
   automatiquement.
4. Partagez le lien principal : les testeurs cherchent, lisent et
   téléchargent les sujets sans compte, et peuvent signaler une erreur.

**Premier lancement :** l'antivirus télécharge ses signatures pendant 5 à 15
minutes. Les sujets déposés pendant ce temps affichent « Analyse en attente… »,
puis sont traités automatiquement dès que l'antivirus est prêt. Aucun fichier
n'est publié sans avoir été analysé.

## Arrêter, relancer

- **Arrêter** : double-cliquez sur `deploy/arreter-test.cmd` (ou lancez
  `bash deploy/arreter-test.sh`). Les données sont conservées.
- **Relancer** : `lancer-test.cmd` à nouveau. Un **nouveau lien** est affiché :
  donnez-le aux testeurs.
- Après un redémarrage de l'ordinateur, ouvrez Docker Desktop, puis relancez.

## En cas de problème

| Message | Que faire |
|---|---|
| « Docker ne répond pas » | Ouvrez Docker Desktop et attendez qu'il soit prêt, puis relancez. |
| « construction des images impossible » | Vérifiez la connexion internet et l'espace disque, puis relancez. Envoyez-moi les dernières lignes affichées. |
| « lien public non obtenu » | Le service de tunnel de Cloudflare est peut-être bloqué par le réseau (pare-feu d'entreprise ou d'université). Essayez avec une autre connexion, par exemple un partage de connexion mobile. |
| La connexion à l'administration échoue sur `http://localhost:8080` | C'est normal : la connexion exige https. Utilisez le lien public. |
| Un sujet reste « Analyse en attente… » plus de 20 minutes | Lancez `docker compose -f deploy/docker-compose.yml logs antivirus worker` et envoyez-moi le résultat. |

Pour tout effacer et repartir de zéro (comptes, sujets, fichiers), lancez
`docker compose -f deploy/docker-compose.yml down -v`, puis supprimez
`deploy/.env`. Cette commande est **irréversible**.

## Ce qui tourne (pour les informaticiens)

| Service | Rôle | Image |
|---|---|---|
| `postgres` | Base de données, avec pgvector | `pgvector/pgvector:pg17` |
| `valkey` | File de traitement (compatible Redis) | `valkey/valkey:8-alpine` |
| `stockage` | Fichiers des sujets, compatible S3 | `chrislusf/seaweedfs` |
| `antivirus` | ClamAV | `clamav/clamav:stable` |
| `migrations` | Mise à jour du schéma, à chaque lancement | construite (`deploy/api.Dockerfile`) |
| `api`, `worker` | API NestJS ; antivirus, extraction de texte, OCR, conversion | construite (`deploy/api.Dockerfile`) |
| `web` | Portail Next.js | construite (`deploy/web.Dockerfile`) |
| `nginx` | Une seule adresse : `/api` vers l'API, le reste vers le portail | `nginx:stable-alpine` |
| `tunnel` | Lien public https, sans compte Cloudflare | `cloudflare/cloudflared` |

Seul Nginx est joignable depuis l'ordinateur (`127.0.0.1:8080`), et rien n'est
ouvert sur le réseau local : le public passe uniquement par le tunnel. Les
cookies de session sont réservés à https (`__Host-`, `Secure`).
