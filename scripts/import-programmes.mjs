#!/usr/bin/env node
// =====================================================================
//  NOVA — Import du recensement des formations scientifiques (PFE)
// =====================================================================
//
//  Source : data/formations/programmes.json, une entrée par établissement
//  (tous campus regroupés) et par type de programme. Ce fichier est construit à
//  partir de l'open data Parcoursup (session 2026), des arrêtés officiels (CTI,
//  grade de licence) et des sites des écoles (majeures).
//
//  Ce que fait le script :
//    1. lit le fichier JSON ;
//    2. convertit chaque entrée au format de la table « formations » :
//       établissement, nom de la formation, lieu, inscription (Parcoursup ou non),
//       commentaires, lien de la formation, liens vers les fiches Parcoursup… ;
//    3. écrit un aperçu JSON dans scripts/out/ ;
//    4. envoie le tout dans Supabase (sauf en mode --dry-run).
//
//  Utilisation (voir aussi docs/IMPORT-PROGRAMMES.md) :
//    npm run formations:apercu     → aperçu sans toucher à la base
//    npm run formations:import     → import dans Supabase
//
//  Options :
//    --dry-run          n'écrit rien dans la base (aperçu seulement)
//    --file=chemin.json autre fichier (défaut : data/formations/programmes.json)
//    --prune            supprime les formations du recensement absentes du fichier
//
//  Ce que le script ne touche JAMAIS :
//    - les formations saisies à la main (source = 'manuel') ;
//    - la colonne « mixite » (badge rose), remplie par l'équipe.
// =====================================================================

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_FILE = join(HERE, "..", "data", "formations", "programmes.json");
const SOURCE = "recensement";
const BATCH = 500;
const SORT_IMPORTED = 1000; // les formations saisies à la main (sort 10…220) restent en tête

// ---------------------------------------------------------------------
// 1. Correspondances
// ---------------------------------------------------------------------

// type_programme du fichier → [type du site (filtre), intitulé court pour le nom]
const TYPES = {
  ingenieur_post_bac:           ["ing", "Diplôme d'ingénieur"],
  ingenieur_entree_bac2:        ["ing", "Diplôme d'ingénieur"],
  ingenieur_formation_continue: ["ing", "Diplôme d'ingénieur"],
  bachelor_ecole_ingenieurs:    ["bachelor", "Bachelor"],
  cpge_scientifique:            ["prepa", "Classe prépa"],
  cupge:                        ["prepa", "CUPGE"],
  annee_preparatoire:           ["prepa", "Année préparatoire"],
  cmi:                          ["licence", "CMI"],
  cpes:                         ["licence", "CPES"],
  licence:                      ["licence", "Licence"],
  double_licence:               ["licence", "Double licence"],
  but:                          ["but", "BUT"],
  bts:                          ["bts", "BTS"],
  deust:                        ["autre", "DEUST"],
  licence_pro:                  ["autre", "Licence professionnelle"],
  du_de:                        ["autre", "Diplôme d'établissement"],
  titre_pro_rncp:               ["autre", "Titre RNCP"],
};

const ACCES = { post_bac: "postbac", bac_plus_2: "postprepa", formation_continue: "continue" };
const INSCRIPTIONS = ["parcoursup", "hors_parcoursup", "a_verifier"];

// Spécialités qui ne sont pas des noms de formation (on ne les met pas dans le titre)
const GENERALISTE = "Titre d'ingénieur généraliste (sans spécialité dans l'arrêté)";
const NOT_A_NAME = /^(non precise|cycle preparatoire commun|formation bac ?\+ ?3$|formation valant grade)/;

// Domaines du site (src/lib/constants.js → DOMAINS), reconnus par mots-clés dans les
// spécialités et les majeures. Textes comparés sans accents ni majuscules.
const DOMAIN_RULES = {
  maths: /mathemat|statisti|actuari|\bmpsi\b|\bmp2i\b/,
  info:  /informati|numerique|internet|reseau|programm|logiciel|donnee|data|cyber|intelligence artificielle|\bia\b|telecom|\bweb\b|developpeur|applications|isima|\bmp2i\b/,
  phys:  /physique|optique|acoustique|nucleaire|astro|sciences de la matiere|\bmpsi\b|\bpcsi\b|\bptsi\b|\btpc\b/,
  chim:  /chimi|materiaux|plasturgie|pharmac|cosmetique|parfum|laboratoire|sciences de la matiere|\bpcsi\b|\btpc\b/,
  bio:   /biolog|biotech|biochim|genetique|sante|medic|vivant|agroalim|agronom|bioanalyse|bioqualit|alimentation|sciences de la vie|aquaculture|oenolog|\bbcpst\b|\btb\b/,
  inge:  /ingenie|industri|mecaniq|mecanicien|mecatroni|metal|mesure|electroni|electrotech|electricite|automati|robotiq|genie |genie$|aeronaut|aerospat|production|maintenance|batiment|btp|travaux|chantier|construct|bois|procedes|processus|produits|technolog|\bptsi\b|\btsi\b/,
  env:   /environnement|energ|ecolog|\beau\b|climat|developpement durable|agricol|agricult|forest|foret|\bmer\b|ocean|geolog|geoscience|nature|paysag|viticult|renovation|\bbcpst\b/,
};

// Régions : le fichier contient quelques variantes (« Île-De-France », « De Corse »…)
// Corrections d'intitulés mal découpés dans le fichier source (séparateur perdu à la
// lecture de l'arrêté CTI, espace manquant…). Clé = texte exact du fichier, valeur = texte
// corrigé. Appliquées aux spécialités avant tout le reste (nom, domaines, recherche).
// Le script signale une correction qui ne sert plus (fichier régénéré et déjà corrigé) :
// il suffit alors de la retirer. Intitulés à vérifier dans l'arrêté (page indiquée dans
// sources.documents_officiels de la fiche).
const CORRECTIONS = {
  "matériauxchimie":       "matériaux-chimie",        // ecole-nationale-superieure-d-ingenieurs-de-caen--ingenieur_entree_bac2
  "mécaniquematériaux":    "mécanique-matériaux",     // polytech-annecy-chambery--ingenieur_post_bac
  "mécaniqueproductique":  "mécanique-productique",   // polytech-annecy-chambery--ingenieur_post_bac
  "chimiebiotechnologies": "chimie-biotechnologies",  // universite-de-strasbourg--ingenieur_entree_bac2
  "Administrateur systèmes,réseaux et cybersécurité (Bac +3)":
    "Administrateur systèmes, réseaux et cybersécurité (Bac +3)", // avama-formations, cs2i-bourgogne (titres RNCP)
};
const correctionsUtilisees = new Set();
function corriger(s) {
  if (Object.hasOwn(CORRECTIONS, s)) { correctionsUtilisees.add(s); return CORRECTIONS[s]; }
  return s;
}

const REGIONS = [
  "Auvergne-Rhône-Alpes", "Bourgogne-Franche-Comté", "Bretagne", "Centre-Val de Loire", "Corse", "Grand Est",
  "Guadeloupe", "Guyane", "Hauts-de-France", "Île-de-France", "La Réunion", "Martinique", "Mayotte", "Normandie",
  "Nouvelle-Aquitaine", "Occitanie", "Pays de la Loire", "Polynésie française", "Provence-Alpes-Côte d'Azur",
];

// ---------------------------------------------------------------------
// 2. Petits utilitaires
// ---------------------------------------------------------------------
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, "").split("=");
  return [k, v ?? true];
}));
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "'").toLowerCase().trim();
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);
const isUrl = (s) => /^https?:\/\//i.test(s || "");
const uniq = (a) => [...new Set(a.map(clean).filter(Boolean))];
const log = (...m) => console.log("·", ...m);

const regionKey = (s) => norm(s).replace(/^(de la|de l'|de)\s+/, "").replace(/[^a-z]/g, "");
const REGION_BY_KEY = new Map(REGIONS.map((r) => [regionKey(r), r]));
const fixRegion = (r) => REGION_BY_KEY.get(regionKey(r)) || clean(r);

// ---------------------------------------------------------------------
// 3. Conversion d'une entrée du fichier → ligne de la table « formations »
// ---------------------------------------------------------------------

// Nom de la formation, à partir du type et des spécialités.
//   1 spécialité                 → « BTS – Electrotechnique »
//   spécialité déjà autoportante → « Bachelor Cybersécurité »
//   plusieurs, courtes           → « Classe prépa – MPSI, PCSI, MP2I »
//   plusieurs, longues           → « BTS – 8 spécialités » (liste affichée sur la fiche)
function buildName(p, short) {
  const specs = p.specialisations.map(clean).filter((s) => s && !NOT_A_NAME.test(norm(s)));
  if (specs.includes(GENERALISTE)) {
    const others = specs.filter((s) => s !== GENERALISTE);
    return others.length ? `${short} – généraliste et ${others.length} spécialité${others.length > 1 ? "s" : ""}` : `${short} généraliste`;
  }
  if (!specs.length) return short;
  if (specs.length === 1) {
    const s = specs[0];
    // « Bachelor Cybersécurité », « Classe préparatoire aux études supérieures - … », « Titre professionnel - … »
    if (norm(s).startsWith(norm(short)) || /^(bachelor|classe preparatoire|cycle|cursus|titre|diplome|preparation|programme)/.test(norm(s))) return s;
    return `${short} – ${cap(s)}`;
  }
  const joined = specs.join(", ");
  return joined.length <= 60 ? `${short} – ${joined}` : `${short} – ${specs.length} spécialités`;
}

function detectDomains(p, siteType) {
  const hay = norm([...p.specialisations, ...p.majeures.liste, p.type_programme_libelle].join(" | "));
  const found = Object.entries(DOMAIN_RULES).filter(([, re]) => re.test(hay)).map(([k]) => k);
  if (["ing", "bachelor"].includes(siteType) && !found.includes("inge")) found.push("inge");
  return found;
}

// Courte description, construite uniquement à partir des champs du fichier
function buildDescription(p) {
  const parts = [];
  const niveau = [p.niveau_entree_libelle && `Entrée : ${p.niveau_entree_libelle.charAt(0).toLowerCase()}${p.niveau_entree_libelle.slice(1)}`,
    p.niveau_sortie_libelle && p.niveau_sortie_libelle !== "variable" && `diplôme ${p.niveau_sortie_libelle}`].filter(Boolean).join(", ");
  if (niveau) parts.push(`${niveau}.`);
  if (p.accreditation) parts.push(`${cap(clean(p.accreditation))}.`);
  return parts.join(" ").replace(/\.\./g, ".");
}

function toFormation(p, runAt) {
  p = { ...p, specialisations: p.specialisations.map(corriger) };
  const t = TYPES[p.type_programme];
  if (!t) throw new Error(`${p.id} : type_programme inconnu « ${p.type_programme} »`);
  if (!INSCRIPTIONS.includes(p.inscription)) throw new Error(`${p.id} : inscription inconnue « ${p.inscription} »`);
  const [type, short] = t;
  const regions = uniq(p.regions.map(fixRegion));
  const m = p.majeures || { statut: "non_applicable", liste: [], remarque: null, sources: [] };
  const fiches = (p.sources.parcoursup_fiches || []).filter(isUrl);
  const siteUrls = (m.sources || []).filter(isUrl);

  return {
    id: p.id,
    name: cut(buildName(p, short), 200),
    type,
    type_detail: clean(p.type_programme_libelle) || null,
    acces: [ACCES[p.niveau_entree] || "postbac"],
    statut: "",
    etablissement: clean(p.etablissement),
    lieu: cut(uniq(p.campus).join(", "), 400),
    region: regions[0] || null,
    regions,
    domaines: detectDomains(p, type),
    description: buildDescription(p),
    specialisations: uniq(p.specialisations),
    majeures: m.statut === "non_applicable" ? null : { statut: m.statut, liste: m.liste, remarque: m.remarque, sources: siteUrls },
    inscription: p.inscription,
    inscription_libelle: clean(p.inscription_libelle) || null,
    apprentissage: !!p.apprentissage_possible,
    commentaires: uniq(p.commentaires),
    // Lien de la formation : page du site officiel de l'école (relevée pour les titres
    // d'ingénieur généralistes). Les autres entrées n'ont pas de lien dans le fichier.
    url: siteUrls[0] || null,
    onisep_url: null,
    parcoursup_fiches: fiches,
    documents_officiels: uniq(p.sources.documents_officiels || []),
    sort: SORT_IMPORTED,
    source: SOURCE,
    source_id: p.id,
    last_seen: runAt,
    // « mixite » est volontairement absente : elle n'est jamais écrasée.
  };
}

// ---------------------------------------------------------------------
// 4. Envoi dans Supabase
// ---------------------------------------------------------------------
async function connect() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("\n✖ SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY manquent.");
    console.error("  Copiez scripts/.env.import.example en scripts/.env.import et remplissez-le,");
    console.error("  ou lancez d'abord un aperçu sans base : npm run formations:apercu");
    process.exit(1);
  }
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, key, { auth: { persistSession: false } });
}

async function upload(db, rows, runAt) {
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = rows.slice(i, i + BATCH);
    const { error } = await db.from("formations").upsert(part, { onConflict: "id" });
    if (error) {
      const hint = /column|constraint|violates check/i.test(error.message)
        ? "\n  → Avez-vous exécuté supabase/migration-07-recensement-formations.sql ?" : "";
      throw new Error(`Envoi du lot ${i / BATCH + 1} : ${error.message}${hint}`);
    }
    log(`${Math.min(i + BATCH, rows.length)} / ${rows.length} formations envoyées`);
  }
  if (args.prune) {
    const { error, count } = await db.from("formations").delete({ count: "exact" })
      .eq("source", SOURCE).lt("last_seen", runAt);
    if (error) throw new Error(`Nettoyage : ${error.message}`);
    log(`${count ?? 0} formation(s) supprimée(s) car absentes du nouveau fichier`);
  }
}

// ---------------------------------------------------------------------
// 5. Programme principal
// ---------------------------------------------------------------------
async function main() {
  const runAt = new Date().toISOString();
  const file = args.file ? resolve(String(args.file)) : DEFAULT_FILE;
  log(`Lecture de ${file}`);
  const programmes = JSON.parse((await readFile(file, "utf8")).replace(/^﻿/, ""));
  if (!Array.isArray(programmes)) throw new Error("Le fichier doit contenir une liste d'entrées (tableau JSON).");

  const rows = programmes.map((p) => toFormation(p, runAt));
  const ids = new Set();
  for (const r of rows) {
    if (ids.has(r.id)) throw new Error(`Identifiant en double dans le fichier : ${r.id}`);
    ids.add(r.id);
  }
  rows.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, "fr"));

  const count = (f) => Object.entries(rows.reduce((m, r) => ((m[f(r)] = (m[f(r)] || 0) + 1), m), {}))
    .map(([k, n]) => `${k} ${n}`).join(" · ");
  log(`${rows.length} formations :`, count((r) => r.type));
  log("Inscription :", count((r) => r.inscription));
  log(`Avec lien vers la formation : ${rows.filter((r) => r.url).length} · avec fiche(s) Parcoursup : ${rows.filter((r) => r.parcoursup_fiches.length).length}`);
  if (correctionsUtilisees.size) log(`${correctionsUtilisees.size} intitulé(s) corrigé(s) (table CORRECTIONS)`);
  const inutiles = Object.keys(CORRECTIONS).filter((k) => !correctionsUtilisees.has(k));
  if (inutiles.length) console.warn(`  ⚠ Correction(s) sans effet, à retirer de CORRECTIONS : ${inutiles.join(" ; ")}`);
  const noDomain = rows.filter((r) => !r.domaines.length);
  if (noDomain.length) log(`${noDomain.length} formation(s) sans domaine reconnu (affichées quand même), ex. : ${noDomain.slice(0, 3).map((r) => r.name).join(" ; ")}`);

  const outDir = join(HERE, "out");
  await mkdir(outDir, { recursive: true });
  const outFile = join(outDir, "programmes-apercu.json");
  await writeFile(outFile, JSON.stringify(rows, null, 2));
  log(`Aperçu écrit dans ${outFile}`);

  if (args["dry-run"]) { log("Mode --dry-run : rien n'a été envoyé dans la base."); return; }
  if (!rows.length) throw new Error("Aucune formation dans le fichier : import annulé pour ne rien effacer par erreur.");

  const db = await connect();
  await upload(db, rows, runAt);
  log("Import terminé ✦  Sources : Parcoursup (open data MESR), arrêtés CTI et grade de licence, sites des écoles.");
}

main().catch((e) => { console.error("\n✖", e.message); process.exit(1); });
