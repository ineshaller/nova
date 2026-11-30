# Import des événements des acteurs

Les événements des structures étudiées dans l'état de l'art (Elles bougent, Femmes & Sciences, Ingénieuses,
L'Oréal-UNESCO, Entract…) ne sont plus saisis à la main dans `seed.sql`. Ils viennent du **relevé CSV** de
septembre 2026 à août 2027, chargé dans la table `events` par `scripts/import-evenements.mjs`.

Ce qui reste saisi à la main : les journées mondiales, la Fête de la science, le Prix Irène Joliot-Curie, les
Journées « Filles, maths et informatique », les éditions passées, et tout ce que l'équipe, les partenaires ou
les visiteuses ajoutent depuis le site.

---

## 1. Les fichiers (`data/evenements/`)

| Fichier | Contenu | Ce que l'import en garde |
|---|---|---|
| `02_elles_bougent_detail.csv` | chaque action du calendrier Elles bougent | tout |
| `03_autres_structures_detail.csv` | chaque événement daté des 14 autres structures | tout |
| `01_synthese.csv` | un programme ou grand rendez-vous par ligne | uniquement les **programmes d'Elles bougent** absents du fichier 02 (Semaine de l'industrie, Premiers Stages, Forum Réseaux & Carrières, Innovatech lycée…) |

La synthèse recoupe les fichiers détaillés. Pour éviter les doublons, une ligne de synthèse est écartée si son
lien (description ou inscription) figure déjà dans le fichier 02, ou si elle renvoie vers l'onglet détaillé.
Les autres structures sont entièrement couvertes par le fichier 03 (liste `SYNTHESE_STRUCTURES` en haut du
script).

Les colonnes sont les mêmes dans les 3 fichiers et sont reconnues par leur intitulé (sans tenir compte des
accents ni des majuscules) : structure, date, nom, public, lien, lien d'inscription, date butoir,
commentaires, statut.

## 2. Conversion d'une ligne

| Colonne Nova | Remplie avec |
|---|---|
| `id` | `imp-<acteur>-<empreinte>` calculée sur structure + lien + nom : stable d'un import à l'autre (les favoris sont conservés), mais elle change si vous modifiez le nom ou le lien d'un événement dans le CSV |
| `actor_id`, `org` | la structure, associée à sa fiche acteur (liste `ACTORS` du script) |
| `start_date`, `end_date` | lues dans la date en texte libre (voir ci-dessous) |
| `date_label` | la date d'origine, affichée telle quelle sur la carte quand elle est approximative (« Mi-mars 2027 », « 05/11, 24/11 et 26/11/2026 ») |
| `horaire` | « 10h00–17h00 » s'il figure dans la date |
| `status` | `year` pour « Toute l'année / Année scolaire 2026-2027 » ; `est` si le relevé dit « À CONFIRMER » ou si la date contient « autour du », « ~ », « prévisionnel » ; sinon `ok` |
| `pub` | Collégiennes → `col`, Lycéennes → `lyc`, Étudiantes → `etu`, Ingénieures / doctorantes / marraines → `pro`, grand public / parents / enseignant·es / primaire → `all` |
| `cat` | déduite du nom : prix et concours → `prix` ; Entract, forums emploi, stages → `emploi` ; semaine de plusieurs jours → `campagne` ; journée mondiale → `jour` ; sinon `rencontre` |
| `place` | la partie du commentaire juste après le statut (« PASSÉ – **Nancy**. Action… ») si elle ressemble à un lieu, sinon « Lieu à préciser » |
| `description` | le reste du commentaire |
| `inscription` | consigne d'inscription et date butoir, affichées sur la carte tant que l'événement n'est pas passé |
| `inscription_url` | lien d'inscription s'il diffère du lien de l'événement (bouton « S'inscrire ») |
| `source`, `source_file`, `last_seen` | `import`, fichier d'origine, date de l'import |

Les lignes « NON TROUVÉ » sont ignorées. Si une date n'est pas reconnue, la ligne est ignorée et signalée
dans le terminal.

**Formats de date reconnus** : `24/10/2026 – 10h00-17h00`, `26/10/2026 → 01/12/2026`, `01/09 → 31/12/2026`,
`05/11, 24/11 et 26/11/2026`, `Jusqu'au 07/09/2026`, `Autour du 8 mars 2027`, `~08/03/2027`,
`Novembre 2026`, `Début / Mi- / Fin janvier 2027`, `Octobre → décembre 2026`, `Février-mars 2027`,
`Printemps 2027`, `Été 2027`, `Toute l'année 2026-2027`, `Année scolaire 2026-2027`.

## 3. Mode d'emploi

### Une seule fois
1. Exécutez `supabase/migration-06-import-evenements.sql` dans Supabase (SQL Editor → New query → Run).
   Elle ajoute les nouvelles colonnes, autorise `source = 'import'` et retire les 10 événements de
   `seed.sql` que le relevé remplace (Semaine de l'industrie, Ingénieuses 2027, L'Oréal-UNESCO…).
2. Le fichier `scripts/.env.import` est le même que pour l'import des formations
   (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`, voir `docs/IMPORT-FORMATIONS.md`).

### Les commandes
```bash
npm run evenements:apercu                    # aperçu → scripts/out/evenements-apercu.json, rien n'est envoyé
npm run evenements:import                    # import dans Supabase
npm run evenements:import -- --prune         # supprime aussi les événements importés retirés du CSV
npm run evenements:import -- --sans-passes   # n'importe pas les événements déjà passés
npm run evenements:import -- --dir=chemin    # autre dossier contenant les 3 CSV
```

### Mettre à jour le relevé
Modifiez ou remplacez les CSV dans `data/evenements/` (mêmes noms de fichiers), lancez l'aperçu pour
vérifier, puis l'import avec `--prune`. Un événement importé que l'équipe corrige depuis le site sera
**écrasé** au prochain import : corrigez plutôt la ligne du CSV.

## 4. En cas de problème

| Message | Que faire |
|---|---|
| `Structure(s) inconnue(s) : …` | Une nouvelle structure apparaît dans le relevé. Ajoutez-la dans `ACTORS` en haut du script, avec l'identifiant de sa fiche dans la table `actors` (à créer si besoin). |
| `colonnes introuvables` | Un intitulé de colonne a changé : ajoutez-le dans `COLUMNS` en haut du script. |
| `date(s) non reconnue(s)` | Réécrivez la date dans un des formats ci-dessus. |
| `violates check constraint "events_source_check"` ou `column … does not exist` | La migration 06 n'a pas été exécutée. |
| Un événement est mal classé | Ajustez `detectCat` (catégorie), `detectPub` (public) ou `PLACE_BAD` (lieu) dans le script, puis relancez l'aperçu. |
