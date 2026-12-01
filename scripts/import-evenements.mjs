#!/usr/bin/env node
// =====================================================================
//  NOVA — Import des événements des acteurs depuis le relevé CSV
// =====================================================================
//
//  Source : le relevé des événements des structures STEM au féminin
//  (sept. 2026 → août 2027), dans le dossier data/evenements/ :
//    01_synthese.csv                 un programme / grand rendez-vous par ligne
//    02_elles_bougent_detail.csv     chaque action du calendrier Elles bougent
//    03_autres_structures_detail.csv chaque événement daté des autres structures
//
//  Ce que fait le script :
//    1. lit les 3 fichiers (mêmes colonnes dans les 3) ;
//    2. évite les doublons : les fichiers détaillés (02 et 03) sont importés en
//       entier ; la synthèse (01) n'apporte que les programmes d'Elles bougent
//       qui ne sont pas déjà dans le fichier 02 (voir SYNTHESE_STRUCTURES) ;
//    3. convertit chaque ligne au format de la table « events » : dates lues dans
//       le texte libre, public, catégorie, lieu, inscription, association liée ;
//    4. écrit un aperçu JSON dans scripts/out/ ;
//    5. envoie le tout dans Supabase (sauf en mode --dry-run).
//
//  Utilisation (voir aussi docs/IMPORT-EVENEMENTS.md) :
//    npm run evenements:apercu     → aperçu sans toucher à la base
//    npm run evenements:import     → import dans Supabase
//
//  Options :
//    --dry-run        n'écrit rien dans la base (aperçu seulement)
//    --dir=chemin     autre dossier contenant les 3 CSV (défaut : data/evenements)
//    --prune          supprime les événements importés absents des fichiers
//    --sans-passes    n'importe pas les événements déjà passés
//
//  Ce que le script ne touche JAMAIS : les événements saisis par l'équipe sur le
//  site, les propositions, et ceux publiés par une association partenaire.
// =====================================================================

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------
// 1. Réglages
// ---------------------------------------------------------------------
const FILES = {
  synthese: "01_synthese.csv",
  ellesBougent: "02_elles_bougent_detail.csv",
  autres: "03_autres_structures_detail.csv",
};

// Structures pour lesquelles la synthèse apporte des lignes absentes des fichiers
// détaillés. Les autres structures sont entièrement couvertes par le fichier 03.
const SYNTHESE_STRUCTURES = ["Elles bougent"];

// Événements du relevé que Nova n'affiche pas (comparés au nom, sans accents ni majuscules).
// Les journées portes ouvertes d'écoles (Epitech, ISEP, UTBM, ESIEE, IUT…) sont écartées :
// ce sont des rendez-vous d'orientation généraux, pas des actions pour les filles.
const EXCLUDE_TITLES = [
  /^journees? portes ouvertes/,
];

// Nom de la structure dans le CSV → identifiant de l'acteur dans la table « actors ».
// Une nouvelle structure dans le relevé ? Ajoutez-la ici (l'import s'arrête sinon).
const ACTORS = {
  "elles bougent": "eb-0",
  "hellotechgirls": "htg",
  "ellestime": "ellestime",
  "science factor": "sf",
  "wi-filles (face)": "wifilles",
  "becomtech": "becomtech",
  "femmes & sciences": "fs-3",
  "capital filles": "capfilles",
  "deviens inge (cdefi)": "deviens-inge",
  "ingenieuses (cdefi)": "cd-4",
  "women@capgemini": "wcap",
  "entract": "entract",
  "l'oreal-unesco": "fl-5",
  "plan filles et maths": "plan-fm",
  "girls go stem (eit)": "ggs",
};

// Colonnes attendues (comparées sans accents ni majuscules)
const COLUMNS = {
  org:      ["Association / structure"],
  date:     ["Date de l'évènement", "Date de l'événement"],
  title:    ["Nom de l'évènement", "Nom de l'événement"],
  audience: ["À qui il s'adresse"],
  url:      ["Lien de l'évènement (description)", "Lien de l'événement (description)"],
  signup:   ["Lien pour s'inscrire"],
  deadline: ["Date butoir pour s'inscrire"],
  comment:  ["Commentaires"],
  status:   ["Statut"],  // l'intitulé complet est « Statut (au 30/11/2026) »
};

// Les programmes « toute l'année » couvrent cette année scolaire
const SCHOOL_YEAR = ["2026-09-01", "2027-08-31"];
const BATCH = 500;

// ---------------------------------------------------------------------
// 2. Petits utilitaires
// ---------------------------------------------------------------------
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, ...v] = a.replace(/^--/, "").split("=");
  return [k, v.length ? v.join("=") : true];
}));
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "'").toLowerCase().trim();
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);
const log = (...m) => console.log("·", ...m);
const pad = (n) => String(n).padStart(2, "0");
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y, m) => new Date(y, m, 0).getDate();
const EMPTY = new Set(["", "—", "-", "–"]);
const blank = (s) => EMPTY.has(clean(s));
const urlKey = (u) => norm(u).replace(/\/+$/, "");

// Lecture d'un CSV (séparateur « , » ou « ; », guillemets, retours à la ligne dans les cellules)
function parseCsv(text) {
  text = text.replace(/^﻿/, "");
  const firstLine = text.slice(0, text.indexOf("\n"));
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows = [];
  let row = [], cell = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false; }
      else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const header = rows.shift().map(clean);
  return { header, rows: rows.filter((r) => r.some((c) => clean(c))) };
}

function mapColumns(header, file) {
  const h = header.map(norm);
  const idx = {};
  const missing = [];
  for (const [field, names] of Object.entries(COLUMNS)) {
    const i = h.findIndex((col) => names.some((n) => col === norm(n) || col.startsWith(norm(n) + " (")));
    if (i < 0) missing.push(`${field} (${names[0]})`);
    idx[field] = i;
  }
  if (missing.length) {
    throw new Error(`${file} : colonnes introuvables : ${missing.join(", ")}\n  Colonnes présentes : ${header.join(" | ")}`);
  }
  return idx;
}

// ---------------------------------------------------------------------
// 3. Lecture des dates écrites en texte libre
// ---------------------------------------------------------------------
//  « 24/10/2026 – 10h00-17h00 »          → 24/10/2026, horaire 10h00–17h00
//  « 01/09 → 31/12/2026 »                → du 01/09/2026 au 31/12/2026
//  « 05/11, 24/11 et 26/11/2026 »        → du 05/11 au 26/11 (texte d'origine affiché)
//  « Mi-mars 2027 », « Début février 2027 », « Printemps 2027 », « Octobre → décembre 2026 »
//  « Autour du 8 mars 2027 », « ~08/03/2027 »                → date estimée
//  « Toute l'année 2026-2027 », « Année scolaire 2026-2027 » → toute l'année
const MONTHS = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
const SEASONS = { printemps: [3, 20, 6, 20], ete: [6, 21, 8, 31], automne: [9, 22, 12, 20], hiver: [12, 21, 3, 19] };
const M = Object.keys(MONTHS).join("|");
const TOKEN = new RegExp(
  [
    String.raw`(?<d1>\d{1,2})\/(?<m1>\d{1,2})(?:\/(?<y1>\d{4}))?`,            // 24/10/2026 ou 24/10
    String.raw`(?<d2>\d{1,2}) (?<m2>${M})(?: (?<y2>\d{4}))?`,                // 8 mars 2027
    String.raw`(?:(?<part>debut|mi|fin)[ -])?(?<m3>${M})(?: (?<y3>\d{4}))?`, // mi-mars 2027, octobre
    String.raw`(?<season>printemps|ete|automne|hiver)(?: (?<y4>\d{4}))?`,   // printemps 2027
  ].join("|"),
  "g",
);
const APPROX = /autour|~|a confirmer|previsionnel|prevu|estim/;
const WHOLE_YEAR = /toute l'annee|annee scolaire|^\d{4}-\d{4}|^\d{4} – dates|dates? (locales|non precisees|a confirmer)/;

function parseDate(raw) {
  const text = norm(raw).replace(/\s+/g, " ");
  const time = (raw.match(/(\d{1,2}h\d{0,2})\s*-\s*(\d{1,2}h\d{0,2})/) || []).slice(1);
  const horaire = time.length ? `${time[0]}–${time[1]}` : null;

  const tokens = [];
  for (const m of text.matchAll(TOKEN)) {
    const g = m.groups;
    if (g.d1) tokens.push({ kind: "day", d: +g.d1, m: +g.m1, y: g.y1 && +g.y1 });
    else if (g.d2) tokens.push({ kind: "day", d: +g.d2, m: MONTHS[g.m2], y: g.y2 && +g.y2 });
    else if (g.m3) tokens.push({ kind: "month", part: g.part, m: MONTHS[g.m3], y: g.y3 && +g.y3 });
    else tokens.push({ kind: "season", s: g.season, y: g.y4 && +g.y4 });
  }

  if (!tokens.length || (WHOLE_YEAR.test(text) && !tokens.some((t) => t.kind === "day"))) {
    if (!WHOLE_YEAR.test(text) && !/^20\d\d/.test(text)) return null; // aucune date reconnue
    const y = (text.match(/(20\d\d)-(20\d\d)/) || [])[1];
    return { start: y ? `${y}-09-01` : SCHOOL_YEAR[0], end: y ? `${+y + 1}-08-31` : SCHOOL_YEAR[1], year: true, exact: false, approx: false, horaire };
  }

  // Années manquantes : on reprend celle de la mention suivante (« 01/09 → 31/12/2026 »),
  // en reculant d'un an si le mois est plus tard dans l'année (« novembre → février 2027 »).
  let next = null;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i];
    const month = t.m ?? SEASONS[t.s][0];
    if (t.y) next = { y: t.y, m: month };
    else if (next) t.y = month > next.m ? next.y - 1 : next.y;
    if (t.y) next = { y: t.y, m: month };
  }
  const fallbackYear = tokens.find((t) => t.y)?.y ?? new Date().getFullYear();
  for (const t of tokens) t.y ??= fallbackYear;

  const spans = tokens.map((t) => {
    if (t.kind === "day") return [iso(t.y, t.m, t.d), iso(t.y, t.m, t.d)];
    if (t.kind === "season") {
      const [m1, d1, m2, d2] = SEASONS[t.s];
      return [iso(t.y, m1, d1), iso(m2 < m1 ? t.y + 1 : t.y, m2, d2)];
    }
    const [a, b] = { debut: [1, 10], mi: [11, 20], fin: [21, lastDay(t.y, t.m)] }[t.part] || [1, lastDay(t.y, t.m)];
    return [iso(t.y, t.m, a), iso(t.y, t.m, b)];
  });
  const start = spans.map((s) => s[0]).sort()[0];
  const end = spans.map((s) => s[1]).sort().at(-1);

  // « Exacte » = une date du jour, ou un intervalle de deux dates du jour, sans approximation.
  const approx = APPROX.test(text);
  const exact = !approx && tokens.every((t) => t.kind === "day") && tokens.length <= 2
    && !/ et |,/.test(text.replace(/\(.*?\)/g, ""));
  return { start, end: end > start ? end : null, year: false, exact, approx, horaire };
}

// ---------------------------------------------------------------------
// 4. Public, catégorie, lieu, inscription
// ---------------------------------------------------------------------
function detectPub(text) {
  const t = norm(text);
  const pub = new Set();
  if (/collegienne/.test(t)) pub.add("col");
  if (/lyceenne/.test(t)) pub.add("lyc");
  if (/etudiante/.test(t)) pub.add("etu");
  if (/ingenieure|doctorante|chercheuse|professionnel|marraine|intervenant|relais|reseau elles bougent/.test(t)) pub.add("pro");
  if (/grand public|tout public|parents|primaire|enseignant|proviseur|ecoles\b|etablissement|scolaires|familles|lycees preinscrits|mjc|mediatheque/.test(t)) pub.add("all");
  if (!pub.size) pub.add("all");
  return [...pub];
}

// Catégories du site : jour, rencontre, prix, emploi, campagne (voir src/lib/constants.js)
// « Semaine nationale » : seulement pour les temps forts de plusieurs jours (une visite
// d'une journée « Semaine de l'industrie chez … » reste une rencontre).
function detectCat(title, start, end, org) {
  const t = norm(title);
  const days = end ? (new Date(end) - new Date(start)) / 864e5 : 0;
  if (/journee (internationale|mondiale)/.test(t)) return "jour";
  if (days >= 4 && /\bsemaines? (de|des|du)\b|elles bougent pour l.orientation \(/.test(t)) return "campagne";
  if (/\bprix\b(?! nobel)|concours|challenge|award|palmares|laureat|appel a (projets|candidatures)|science factor|votes|finalistes|ingenieuses 20\d\d/.test(t)) return "prix";
  if (/stage de fin|premier emploi|job|recrutement|reseaux & carrieres|promotion printemps/.test(t) || norm(org) === "entract") return "emploi";
  return "rencontre";
}

const STATUS_WORDS = /^(passe|en cours|a venir|a confirmer|non trouve|non publie|preinscriptions closes)(\s*\/\s*(en cours|a venir))?$/;
const PLACE_BAD = /[:;~+%€/]|gagner|limite|precise|\b20\d\d\b|^(en 20|puis|exemple|ensuite|gratuit|mandat|candidatures|inscriptions|accompagnement|aucun|filleules|video|programme|organise|deploye|declinaison|journee|demarre|transport|hackathon|edition|accord|finalisation|filieres|\d)/;

// « PASSÉ – Nancy. Action du calendrier Elles bougent. » → lieu « Nancy », reste « Action du calendrier… »
function splitComment(comment) {
  const c = clean(comment);
  const m = c.match(/^([^–]+?)\s+–\s+(.*)$/);
  if (STATUS_WORDS.test(norm(c))) return { place: null, rest: "" }; // commentaire = statut seul
  if (!m || !STATUS_WORDS.test(norm(m[1]))) return { place: null, rest: c };
  const body = m[2];
  const dot = body.search(/\.(\s|$)/);
  const first = (dot < 0 ? body : body.slice(0, dot)).trim();
  const looksLikePlace = first.length <= 60 && first.split(/\s+/).length <= 7 && !PLACE_BAD.test(norm(first));
  if (!looksLikePlace) return { place: null, rest: body };
  return { place: first, rest: dot < 0 ? "" : body.slice(dot + 1).trim() };
}

function splitSignup(signup, eventUrl) {
  const s = clean(signup);
  const url = (s.match(/https?:\/\/[^\s)]+/) || [])[0] || null;
  let note = clean(s.replace(/https?:\/\/[^\s)]+/, "").replace(/^[\s–:-]+|[\s–:-]+$/g, "").replace(/[\s–-]+visio$/i, "").replace(/^\((.*)\)$/, "$1"));
  if (/^(voir la page|idem|—)/i.test(note)) note = "";
  return { url: url && urlKey(url) !== urlKey(eventUrl) ? url : null, note };
}

function buildInscription(signupNote, deadline) {
  // « Non publiée » et « Passée » n'apportent rien ; « Non publiée (places limitées) » → « places limitées »
  const d = clean(deadline).replace(/^non publi[ée]e\s*/i, "").replace(/^\((.*)\)$/, "$1").replace(/^pass[ée]e$/i, "");
  const parts = [];
  if (signupNote) parts.push(signupNote);
  if (!blank(d) && !/^voir la page/i.test(d)) {
    parts.push(/^[~\d]|^a confirmer|^non publiee|^passee|^preinscription/i.test(norm(d)) ? `date limite : ${d}` : d);
  }
  const txt = parts.join(" · ");
  return txt ? txt.charAt(0).toUpperCase() + txt.slice(1) : null;
}

// ---------------------------------------------------------------------
// 5. Conversion d'une ligne
// ---------------------------------------------------------------------
function toEvent(cells, idx, file, runAt, problems) {
  const get = (k) => clean(cells[idx[k]]);
  const org = get("org"), title = get("title"), dateText = get("date"), status = norm(get("status"));
  if (!org || !title) return null;
  if (/non trouve/.test(status)) return { skipped: "non trouvé" };
  if (EXCLUDE_TITLES.some((re) => re.test(norm(title)))) return { excluded: true };

  const actorId = ACTORS[norm(org)];
  if (!actorId) { problems.unknownOrgs.add(org); return null; }

  const date = parseDate(dateText);
  if (!date) { problems.dates.push(`${file} : « ${dateText} » (${title})`); return null; }

  const url = /^https?:\/\//.test(get("url")) ? get("url") : null;
  const { place, rest } = splitComment(get("comment"));
  const signup = splitSignup(get("signup"), url);
  const isEst = /a confirmer/.test(status) || date.approx;

  // Identifiant stable d'un import à l'autre : structure + lien + titre
  const hash = createHash("sha1").update(`${norm(org)}|${urlKey(url)}|${norm(title)}`).digest("hex").slice(0, 12);

  return {
    id: `imp-${actorId}-${hash}`,
    start_date: date.start,
    end_date: date.end,
    title: cut(title, 160),
    org,
    place: place || "Lieu à préciser",
    cat: detectCat(title, date.start, date.end, org),
    pub: detectPub(get("audience")),
    status: date.year ? "year" : isEst ? "est" : "ok",
    description: rest,
    url,
    published: true,
    actor_id: actorId,
    source: "import",
    date_label: date.exact || date.year ? null : dateText,
    horaire: date.horaire,
    inscription: buildInscription(signup.note, get("deadline")),
    inscription_url: signup.url,
    source_file: file,
    last_seen: runAt,
  };
}

async function readRows(dir, key) {
  const file = FILES[key];
  const { header, rows } = parseCsv(await readFile(join(dir, file), "utf8"));
  return { file, idx: mapColumns(header, file), rows };
}

// ---------------------------------------------------------------------
// 6. Envoi dans Supabase
// ---------------------------------------------------------------------
async function connect() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("\n✖ SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY manquent.");
    console.error("  Copiez scripts/.env.import.example en scripts/.env.import et remplissez-le,");
    console.error("  ou lancez d'abord un aperçu sans base : npm run evenements:apercu");
    process.exit(1);
  }
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, key, { auth: { persistSession: false } });
}

async function upload(db, rows, runAt) {
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = rows.slice(i, i + BATCH);
    const { error } = await db.from("events").upsert(part, { onConflict: "id" });
    if (error) {
      const hint = /column|source_check/.test(error.message) ? "\n  → La migration 06 a-t-elle été exécutée ? (supabase/migration-06-import-evenements.sql)" : "";
      throw new Error(`Envoi du lot ${i / BATCH + 1} : ${error.message}${hint}`);
    }
    log(`${Math.min(i + BATCH, rows.length)} / ${rows.length} événements envoyés`);
  }
  if (args.prune) {
    const { error, count } = await db.from("events").delete({ count: "exact" })
      .eq("source", "import").lt("last_seen", runAt);
    if (error) throw new Error(`Nettoyage : ${error.message}`);
    log(`${count ?? 0} événement(s) importé(s) supprimé(s) car absents des fichiers`);
  }
}

// ---------------------------------------------------------------------
// 7. Programme principal
// ---------------------------------------------------------------------
async function main() {
  const runAt = new Date().toISOString();
  const dir = resolve(args.dir ? String(args.dir) : join(HERE, "..", "data", "evenements"));
  log(`Lecture des fichiers dans ${dir}`);

  const sources = {
    ellesBougent: await readRows(dir, "ellesBougent"),
    autres: await readRows(dir, "autres"),
    synthese: await readRows(dir, "synthese"),
  };

  // Liens déjà présents dans les fichiers détaillés (pour écarter les doublons de la synthèse)
  const detailUrls = new Set();
  for (const key of ["ellesBougent", "autres"]) {
    const { idx, rows } = sources[key];
    rows.forEach((r) => { if (r[idx.url]) detailUrls.add(urlKey(r[idx.url])); });
  }
  const keepSynthese = (cells, idx) => {
    const g = (k) => clean(cells[idx[k]]);
    if (!SYNTHESE_STRUCTURES.map(norm).includes(norm(g("org")))) return false;
    if (/voir l'onglet/.test(norm(g("signup")))) return false; // ligne qui renvoie vers le fichier détaillé
    if (detailUrls.has(urlKey(g("url")))) return false;
    const signupUrl = (g("signup").match(/https?:\/\/[^\s)]+/) || [])[0];
    return !(signupUrl && detailUrls.has(urlKey(signupUrl)));
  };

  const problems = { unknownOrgs: new Set(), dates: [] };
  const byId = new Map();
  const stats = {};
  let skipped = 0, excluded = 0, duplicates = 0, pastSkipped = 0;
  const todayIso = runAt.slice(0, 10);

  for (const key of ["ellesBougent", "autres", "synthese"]) {
    const { file, idx, rows } = sources[key];
    let kept = 0;
    for (const cells of rows) {
      if (key === "synthese" && !keepSynthese(cells, idx)) { skipped++; continue; }
      const ev = toEvent(cells, idx, file, runAt, problems);
      if (!ev) continue;
      if (ev.skipped) { skipped++; continue; }
      if (ev.excluded) { excluded++; continue; }
      if (args["sans-passes"] && (ev.end_date || ev.start_date) < todayIso) { pastSkipped++; continue; }
      if (byId.has(ev.id)) { duplicates++; continue; }
      byId.set(ev.id, ev);
      stats[ev.org] = (stats[ev.org] || 0) + 1;
      kept++;
    }
    log(`${file} : ${rows.length} lignes → ${kept} événements retenus`);
  }

  if (problems.unknownOrgs.size) {
    throw new Error(`Structure(s) inconnue(s) : ${[...problems.unknownOrgs].join(", ")}\n`
      + "  Ajoutez-les dans la liste ACTORS en haut de scripts/import-evenements.mjs (et dans la table actors).");
  }
  if (problems.dates.length) {
    console.warn(`\n⚠ ${problems.dates.length} date(s) non reconnue(s), lignes ignorées :`);
    problems.dates.forEach((d) => console.warn("   ", d));
  }

  const result = [...byId.values()].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.title.localeCompare(b.title, "fr"));
  log(`${result.length} événements au total`
    + (skipped ? ` · ${skipped} ligne(s) de synthèse ou « non trouvé » écartée(s)` : "")
    + (excluded ? ` · ${excluded} exclu(s) (EXCLUDE_TITLES : portes ouvertes…)` : "")
    + (duplicates ? ` · ${duplicates} doublon(s)` : "")
    + (pastSkipped ? ` · ${pastSkipped} passé(s) écarté(s)` : ""));
  Object.entries(stats).sort((a, b) => b[1] - a[1]).forEach(([o, n]) => log(`   ${String(n).padStart(4)}  ${o}`));
  const st = result.reduce((m, e) => ({ ...m, [e.status]: (m[e.status] || 0) + 1 }), {});
  log(`Statuts : ${st.ok || 0} date confirmée · ${st.est || 0} date estimée · ${st.year || 0} toute l'année`);

  const outDir = join(HERE, "out");
  await mkdir(outDir, { recursive: true });
  const outFile = join(outDir, "evenements-apercu.json");
  await writeFile(outFile, JSON.stringify(result, null, 2));
  log(`Aperçu écrit dans ${outFile}`);

  if (args["dry-run"]) { log("Mode --dry-run : rien n'a été envoyé dans la base."); return; }
  if (!result.length) throw new Error("Aucun événement retenu : import annulé pour ne rien effacer par erreur.");

  const db = await connect();
  await upload(db, result, runAt);
  log("Import terminé ✦");
}

main().catch((e) => { console.error("\n✖", e.message); process.exit(1); });
