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

// ---------- Export d'un événement vers l'agenda ----------
const icsText = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsDate = (iso) => iso.slice(0, 10).replace(/-/g, "");
const nextDay = (iso) => { const d = new Date(iso.slice(0, 10) + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

export function downloadIcs(e) {
  const start = e.start.slice(0, 10);
  const end = (e.end || e.start).slice(0, 10);
  const title = e.status === "est" ? `${e.title} (date estimée)` : e.title;
  const desc = [e.horaire && `Horaire : ${e.horaire}`, e.desc, e.url && `Infos : ${e.url}`, "Ajouté depuis Nova — pfe-nova.vercel.app"].filter(Boolean).join("\n");

  // Android : lien Google Agenda (l'appli n'ouvre pas toujours les fichiers .ics)
  if (/Android/i.test(navigator.userAgent)) {
    const p = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${icsDate(start)}/${icsDate(nextDay(end))}`, details: desc, location: e.place || "" });
    window.open(`https://calendar.google.com/calendar/render?${p}`, "_blank");
    return;
  }

  // En ligne (iPhone, ordinateur) : le fichier .ics vient du serveur Vercel
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) {
    const p = new URLSearchParams({ id: e.id, start, end, title, place: e.place || "", desc: desc.slice(0, 1200), url: e.url || "" });
    window.location.href = `/api/ics?${p}`;
    return;
  }

  // En local (npm run dev) : fichier créé dans la page
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nova//FR", "BEGIN:VEVENT",
    `UID:${e.id}@pfe-nova.vercel.app`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${icsDate(start)}`,
    `DTEND;VALUE=DATE:${icsDate(nextDay(end))}`,
    `SUMMARY:${icsText(title)}`,
    `LOCATION:${icsText(e.place)}`,
    `DESCRIPTION:${icsText(desc)}`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(lines);
  a.download = `nova-${e.id}.ics`;
  document.body.appendChild(a); a.click(); a.remove();
}