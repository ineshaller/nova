# Nova

**Tous les rendez-vous pour oser les sciences, au même endroit.**

**→ [Voir le site](https://pfe-nova.vercel.app)**

Nova est un site web gratuit, consultable sans compte, qui rassemble les événements, les formations et les
témoignages destinés à encourager les filles et les femmes vers les sciences, le numérique et l'ingénierie.

![Page d'accueil de Nova](docs/captures/accueil.png)

## Pourquoi Nova

En France, les filles ne représentent que 25 % des étudiants qui intègrent les formations menant aux métiers
d'ingénieur et du numérique (ministère de l'Éducation nationale, 2025).

Notre questionnaire a recueilli 217 réponses (collégiens, lycéens, étudiants et enseignants). Le manque de
confiance et la peur de l'échec arrivent en tête des freins chez les filles : 71 % les citent, contre 35 % des
garçons. Les formats préférés sont concrets : ateliers pratiques, visites et vidéos courtes.

Les initiatives existent déjà, mais elles sont dispersées. Nova ne les remplace pas : le site sert de
passerelle vers elles. Il s'adresse d'abord aux jeunes filles de 12 à 18 ans, et aussi aux étudiantes, aux
jeunes diplômées et à la communauté éducative.

## L'équipe

Projet de fin d'études, ECE, 2026-2027. Coach référent : Zerrin Ceren.

**Amélie Dupouy, Inès Haller, Manon Loirat et Elia Sylvestre.**

HTG, le nom de notre équipe, vient de HelloTechGirls, une association de l'ECE dont nous avons toutes les
quatre fait partie : Elia en a été présidente, Inès secrétaire générale, Manon et Amélie membres.

## Fonctionnalités

| Onglet | Contenu |
|---|---|
| **Accueil** | prochain rendez-vous, chiffres clés, accès par type d'événement |
| **Agenda** | événements regroupés par mois, filtres par type, public et période, recherche |
| **Calendrier** | vue mensuelle |
| **Formations** | formations scientifiques du supérieur, filtres par type, accès, région, domaine et inscription |
| **Découverte** | témoignages vidéo d'ingénieures, d'étudiantes et de chercheuses |
| **Acteurs** | associations, écoles, entreprises et institutions, classées par approche |
| **Proposer** | proposition d'un événement, publié après validation par l'équipe |
| **Mon compte** | profil, favoris, suggestions ; gestion du contenu pour les partenaires et les admins |

| ![Agenda](docs/captures/agenda.png) | ![Formations](docs/captures/formations.png) |
|---|---|
| Agenda | Écoles et formations |

![Acteurs](docs/captures/acteurs.png)

### Les comptes

| Profil | Peut |
|---|---|
| Visiteuse | consulter tout le site |
| Inscrite | ajouter des favoris, proposer des événements, voir des suggestions selon son niveau et ses intérêts |
| Association partenaire | publier et gérer les événements de son association |
| Admin | modérer les propositions, gérer les événements, les partenaires et les vidéos |

## Technologies

- **Interface** : React 18, Vite 5, CSS sans framework
- **Base de données, comptes et stockage** : Supabase (PostgreSQL, Auth, Storage)
- **Sécurité** : les droits sont appliqués par la base (*Row Level Security*), pas seulement par l'interface
- **Imports de données** : scripts Node.js

## Installation

Prérequis : [Node.js](https://nodejs.org) 20.6 ou plus récent, et un compte [Supabase](https://supabase.com)
(l'offre gratuite suffit).

### 1. Installer le projet

```bash
git clone https://github.com/ineshaller/nova.git
cd nova
npm install
```

### 2. Créer le projet Supabase

Sur [supabase.com](https://supabase.com), créez un nouveau projet.

### 3. Créer la base

Dans **SQL Editor → New query**, exécutez les fichiers du dossier `supabase/` un par un, **dans cet ordre** :

1. `schema.sql`
2. `seed.sql`
3. `migration-02-formations-partenaires.sql`
4. `migration-03-comptes-acteurs.sql`
5. `migration-04-acteurs-etat-de-l-art.sql`
6. `migration-05-logos-acteurs.sql`
7. `migration-06-import-evenements.sql`
8. `migration-07-recensement-formations.sql`
9. `migration-10-email-profils.sql`
10. `migration-11-membres-admin.sql`

La migration 08 vient après l'import des formations (étape 6). La migration 09 est réservée à l'offre Pro
(voir [docs/VIDEOS.md](docs/VIDEOS.md)).

> Sur une base déjà installée, ne relancez pas `schema.sql` : il rétablirait d'anciennes règles de sécurité
> sur les événements.

### 4. Configurer et lancer le site

Copiez `.env.example` en `.env` et remplissez les deux valeurs (Supabase → **Project Settings → API**) :

```
VITE_SUPABASE_URL=https://votre-projet.supabase.co
VITE_SUPABASE_ANON_KEY=votre-cle-anon-publique
```

```bash
npm run dev
```

Pour que les liens de confirmation d'inscription et de mot de passe oublié ramènent sur le site, ajoutez son
adresse dans Supabase → **Authentication → URL Configuration**.

### 5. Importer les données

Copiez `scripts/.env.import.example` en `scripts/.env.import` et remplissez `SUPABASE_URL` et
`SUPABASE_SERVICE_ROLE_KEY`.

> ⚠ La clé `service_role` donne tous les droits sur la base. Ne la mettez jamais dans `.env`, dans une
> variable `VITE_…` ni dans le code.

```bash
npm run evenements:import    # événements des associations (data/evenements/)
npm run formations:import    # formations scientifiques (data/formations/programmes.json)
```

### 6. Fusionner les formations

Exécutez `supabase/migration-08-fusion-formations-manuelles.sql` dans le SQL Editor. Elle pose les badges
« Action pour les filles » sur les formations importées.

### 7. Devenir administratrice

Créez un compte depuis le site, puis demandez à une personne déjà admin de vous nommer : dans
« Mon compte » → onglet **Membres**, elle retrouve votre nom et active l'interrupteur **Admin**.
Pas besoin de passer par Supabase ni d'écrire de requête SQL.

Reconnectez-vous : les onglets **Modération**, **Événements**, **Partenaires** et **Membres** apparaissent
dans « Mon compte ».

> Seule exception : sur une base toute neuve, où personne n'est encore admin, la toute première admin est
> nommée une fois dans le SQL Editor de Supabase :
> `update public.profiles set is_admin = true where email = 'votre@email.fr';`

## Commandes

| Commande | Effet |
|---|---|
| `npm run dev` | lance le site en local |
| `npm run build` | construit la version de production dans `dist/` |
| `npm run preview` | affiche la version construite |
| `npm run evenements:apercu` | aperçu de l'import des événements, sans écrire dans la base |
| `npm run evenements:import` | importe les événements |
| `npm run formations:apercu` | aperçu de l'import des formations, sans écrire dans la base |
| `npm run formations:import` | importe les formations |

Les commandes `onisep:*` correspondent à l'ancienne source de formations : ne les utilisez plus pour
importer, elles créeraient des doublons.

## Données

| Données | Source |
|---|---|
| Formations (2 849) | recensement du PFE : open data Parcoursup 2026, arrêtés officiels, sites des écoles |
| Événements des acteurs (523) | relevé de septembre 2026 à août 2027 |
| Journées mondiales, prix, éditions passées | saisie à partir des sites officiels (`supabase/seed.sql`) |

Certaines dates sont **estimées** d'après l'édition précédente et signalées comme telles sur le site.

## Structure du projet

```
src/
  pages/         un fichier par onglet
  components/    cartes, en-tête, formulaire d'événement
  context/       compte, données et navigation
  lib/           accès à Supabase, constantes, formats
supabase/        schéma, contenu de départ et migrations
scripts/         imports de données
data/            fichiers sources des imports
docs/            guides détaillés
public/          logos
```

## Documentation

- [Import des événements](docs/IMPORT-EVENEMENTS.md)
- [Import des formations](docs/IMPORT-PROGRAMMES.md)
- [Associations partenaires](docs/PARTENARIATS.md)
- [Vidéos](docs/VIDEOS.md)
- [Ancien import Onisep](docs/IMPORT-FORMATIONS.md)

## Licence

© 2026 Amélie Dupouy, Inès Haller, Manon Loirat et Elia Sylvestre. Tous droits réservés.

Les données gardent les conditions de leurs sources d'origine.
