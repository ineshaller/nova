# Import du recensement des formations scientifiques

La page **Formations** de Nova est remplie à partir du recensement des formations scientifiques et techniques
du supérieur fait pour le PFE : `data/formations/programmes.json` (2 849 entrées). Le script
`scripts/import-programmes.mjs` lit ce fichier et l'enregistre dans la table `formations` de Supabase.

Ce recensement **remplace l'ancien import Onisep** (`docs/IMPORT-FORMATIONS.md`) : les deux sources
recensent les mêmes formations et feraient doublon.

---

## 1. D'où viennent les données ?

| Source | Ce qu'elle apporte |
|---|---|
| **Parcoursup** : open data du ministère de l'Enseignement supérieur, « Cartographie des formations Parcoursup », session 2026 | les formations accessibles après le bac, et le lien vers chaque fiche Parcoursup |
| **Arrêté CTI** du 10/12/2024 (JORF 16/01/2025) | les écoles d'ingénieurs et leurs titres accrédités, y compris l'entrée à bac+2 (hors Parcoursup) |
| **Arrêté « grade de licence »** du 3/2/2025 | les bachelors d'écoles d'ingénieurs reconnus |
| **ONISEP**, « Écoles d'ingénieurs : concours, mode d'emploi » | justifie le statut « hors Parcoursup » de l'entrée en cycle ingénieur à bac+2 |
| **Sites officiels des écoles** (décembre 2026) | les majeures et options des titres d'ingénieur généralistes, et le lien vers la page de la formation |

Une entrée du fichier correspond à **un établissement et un type de programme**, tous campus regroupés.
Exemple : tous les BTS du lycée X, ou le cycle ingénieur post-bac de l'ECE (Bordeaux, Lyon, Paris).

**Mise à jour** : les données Parcoursup changent chaque année. Il faut régénérer `programmes.json` à partir
de l'open data de la nouvelle session, puis relancer l'import avec `--prune`.

---

## 2. Ce qu'affiche le site pour chaque formation

| Sur la fiche | Colonne de `formations` | Champ du fichier |
|---|---|---|
| Nom de l'école ou de la fac | `etablissement` | `etablissement` |
| Nom de la formation | `name` | construit à partir du type et des `specialisations` (ex. « BTS – Electrotechnique », « Classe prépa – MPSI, PCSI ») ; quand il y en a beaucoup, le titre donne leur nombre et la liste s'ouvre en dessous |
| Type précis | `type_detail` | `type_programme_libelle` |
| Lieu de la formation | `lieu`, `region`, `regions` | `campus` (« Commune (Département) »), `regions` |
| Inscription via Parcoursup / hors Parcoursup | `inscription`, `inscription_libelle` | `inscription`, `inscription_libelle` (les 2 entrées `a_verifier` sont signalées par un avertissement) |
| Commentaires | `commentaires` | `commentaires` (bloc dépliable) |
| Lien de la formation | `url` | première page de `majeures.sources`, c'est-à-dire le site officiel de l'école. **Seules 124 entrées ont ce lien** : le fichier n'en contient pas d'autre |
| Lien de la fiche Parcoursup | `parcoursup_fiches` | `sources.parcoursup_fiches` (une fiche → un bouton ; plusieurs → liste dépliable) |
| Spécialités | `specialisations` | `specialisations` |
| Majeures / options (écoles d'ingénieurs) | `majeures` | `majeures` (statut `a_verifier` → avertissement, comme le demandent les règles du recensement) |
| Sources officielles | `documents_officiels` | `sources.documents_officiels` (cités, jamais recopiés) |
| Apprentissage | `apprentissage` | `apprentissage_possible` |
| Description courte | `description` | niveau d'entrée, niveau de sortie, accréditation |

Le **type** du filtre est déduit de `type_programme` :

| Filtre du site | `type_programme` |
|---|---|
| École d'ingénieurs (`ing`) | `ingenieur_post_bac`, `ingenieur_entree_bac2`, `ingenieur_formation_continue` |
| Bachelor d'école d'ingénieurs (`bachelor`) | `bachelor_ecole_ingenieurs` |
| Classe préparatoire (`prepa`) | `cpge_scientifique`, `cupge`, `annee_preparatoire` |
| Licence & cursus universitaires (`licence`) | `licence`, `double_licence`, `cmi`, `cpes` |
| BUT (`but`), BTS (`bts`) | `but`, `bts` |
| Autres (`autre`) | `deust`, `licence_pro`, `du_de`, `titre_pro_rncp` |

L'**accès** vient de `niveau_entree` : `post_bac` → « Après le bac », `bac_plus_2` → « Après prépa / bac+2 »,
`formation_continue` → « En formation continue ».

Les **domaines** (Maths, Informatique…) sont reconnus par mots-clés dans les spécialités et les majeures
(`DOMAIN_RULES` dans le script). Une trentaine de remises à niveau « scientifiques » générales n'en ont aucun :
elles restent affichées.

---

## 3. Mode d'emploi

### Une seule fois : préparer la base
1. Exécutez `supabase/migration-07-recensement-formations.sql` dans Supabase (SQL Editor → New query → Run).
   Elle ajoute les colonnes et les types, puis **supprime les formations de l'ancien import Onisep** et les
   favoris qui pointaient vers elles.
2. Si ce n'est pas déjà fait, copiez `scripts/.env.import.example` en `scripts/.env.import` et remplissez
   `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` (voir `docs/IMPORT-FORMATIONS.md`, section 3).

### Les commandes
```bash
# Aperçu sans rien écrire dans la base → scripts/out/programmes-apercu.json
npm run formations:apercu

# Import réel dans Supabase
npm run formations:import

# Après une mise à jour du fichier : supprime aussi les formations qui en ont disparu
npm run formations:import -- --prune

# Autre fichier
npm run formations:import -- --file=chemin/vers/programmes.json
```

### Une seule fois, après le premier import : fusionner les fiches saisies à la main
Exécutez `supabase/migration-08-fusion-formations-manuelles.sql` dans le SQL Editor. Les 22 anciennes fiches
(« EPF », « Groupe INSA », « Tous les BTS »…) décrivaient une école entière et faisaient doublon avec le
recensement. La migration :
- pose leurs **badges roses** « Action pour les filles » sur les fiches du recensement de la même école
  (ex. ParityLab → `epf--ingenieur_post_bac` ; l'action de Polytech Marseille → `polytech-marseille--ingenieur_post_bac`) ;
- reporte les **favoris** des inscrites sur la fiche correspondante ;
- supprime les 22 fiches.

Elle refuse de s'exécuter tant que le recensement n'est pas importé. Toutes les formations du site ont
ensuite la même carte.

### Bon à savoir
L'import est un *upsert* sur l'identifiant `id` du fichier, qui est stable d'une année à l'autre. Relancer
l'import met donc les fiches à jour sans créer de doublon, et les favoris des inscrites sont conservés.

### Ce que le script ne touche jamais
- La colonne `mixite` (badge rose « Action pour les filles ») : pour ajouter ou modifier un badge, éditez-la
  directement sur la fiche du recensement (Supabase → Table Editor → `formations`). `<b>gras</b>` est autorisé.
- Les éventuelles formations saisies à la main (`source = 'manuel'`).

### Ancien import Onisep
Le script `scripts/import-formations.mjs` reste disponible (`npm run onisep:apercu`, `onisep:import`) mais
**ne doit plus être lancé** sur la base : il ajouterait des doublons. Sa relance automatique mensuelle
(GitHub Actions) est coupée.

---

## 4. Limites à garder en tête
- **Lien de la formation** : seules 124 entrées ont une page sur le site de l'école. Pour les autres, la fiche
  Parcoursup donne le lien vers l'établissement.
- **Écoles d'ingénieurs** : les spécialités sont les titres accrédités par la CTI, pas les noms commerciaux des
  écoles. Les majeures changent souvent : elles sont à revérifier chaque année.
- **Quelques doublons de nom** subsistent dans le fichier (ex. `unilasalle--bachelor_ecole_ingenieurs` et
  `bachelor-unilasalle--bachelor_ecole_ingenieurs`) : ne pas les fusionner sans vérifier.
- **Hors périmètre** : MSc, santé, commerce, sciences humaines, STAPS.
- **Intitulés mal découpés** dans le fichier source (ex. « matériauxchimie ») : ils sont corrigés à l'import
  par la table `CORRECTIONS` en haut de `scripts/import-programmes.mjs`. Pour en ajouter un, mettez le texte
  exact du fichier en clé et le texte corrigé en valeur. Le script signale une correction devenue inutile
  après une mise à jour du fichier.
