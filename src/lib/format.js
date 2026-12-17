import { MONTHS } from "./constants.js";

export const today = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };

// "2026-11-16" → Date locale (sans décalage de fuseau)
export const toDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const endOf = (e) => toDate(e.end || e.start);
export const isPast = (e) => endOf(e) < today();

export const fmtDate = (dt) => `${dt.getDate()} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;

export function fmtRange(e) {
  if (e.status === "year") return "Toute l'année scolaire";
  const a = toDate(e.start), b = e.end ? toDate(e.end) : null;
  if (!b) return fmtDate(a);
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${a.getDate()} – ${fmtDate(b)}`;
  return `${a.getDate()} ${MONTHS[a.getMonth()]} – ${fmtDate(b)}`;
}

// Date affichée sur les cartes : la date d'origine quand elle est approximative
// (« Mi-mars 2027 »), sinon la date mise en forme, puis l'horaire s'il est connu.
export const fmtWhen = (e) => (e.dateLabel || fmtRange(e)) + (e.horaire ? ` · ${e.horaire}` : "");

export const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Recherche sans accents ni majuscules
export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const matches = (query, parts) => {
  const q = norm(query.trim());
  if (!q) return true;
  const hay = norm(parts.join(" "));
  return q.split(/\s+/).every((w) => hay.includes(w));
};

// Le champ "mixite" peut contenir <b>…</b> : on échappe tout le reste.
export function safeBold(text) {
  const esc = String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  return esc.replace(/&lt;(\/?)b&gt;/g, "<$1b>");
}

// Export d'un événement vers l'agenda du téléphone (fichier .ics)
const icsText = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsDate = (iso) => iso.slice(0, 10).replace(/-/g, "");
const nextDay = (iso) => { const d = new Date(iso.slice(0, 10) + "T12:00:00"); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); };

export function downloadIcs(e) {
  const start = e.start.slice(0, 10);
  const end = nextDay((e.end || e.start).slice(0, 10)); // la fin est exclue dans le format .ics
  const title = e.status === "est" ? `${e.title} (date estimée)` : e.title;
  const desc = [e.horaire && `Horaire : ${e.horaire}`, e.desc, e.url && `Infos : ${e.url}`, "Ajouté depuis Nova — pfe-nova.vercel.app"].filter(Boolean).join("\n");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nova//FR", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${e.id}@pfe-nova.vercel.app`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${icsDate(start)}`,
    `DTEND;VALUE=DATE:${icsDate(end)}`,
    `SUMMARY:${icsText(title)}`,
    `LOCATION:${icsText(e.place)}`,
    `DESCRIPTION:${icsText(desc)}`,
    e.url ? `URL:${e.url}` : null,
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean).join("\r\n");
  const a = document.createElement("a");
  a.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(lines);
  a.download = `nova-${e.id}.ics`;
  document.body.appendChild(a); a.click(); a.remove();
}