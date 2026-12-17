// Vercel : renvoie un fichier .ics à partir des infos de l'événement passées dans l'adresse.
// Sur iPhone, Safari affiche directement « Ajouter au calendrier ».
const esc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
const compact = (d) => d.replace(/-/g, "");
const nextDay = (d) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

export default function handler(req, res) {
  const q = req.query || {};
  if (!isDate(q.start)) { res.status(400).send("Date manquante"); return; }
  const end = isDate(q.end) ? q.end : q.start;
  const id = String(q.id || "evenement").replace(/[^a-zA-Z0-9_-]/g, "");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nova//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${id}@pfe-nova.vercel.app`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${compact(q.start)}`,
    `DTEND;VALUE=DATE:${compact(nextDay(end))}`,
    `SUMMARY:${esc(String(q.title || "Événement Nova").slice(0, 200))}`,
    q.place ? `LOCATION:${esc(String(q.place).slice(0, 200))}` : null,
    q.desc ? `DESCRIPTION:${esc(String(q.desc).slice(0, 1500))}` : null,
    /^https?:\/\//.test(q.url || "") ? `URL:${q.url}` : null,
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean).join("\r\n");
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", `inline; filename="nova-${id}.ics"`);
  res.status(200).send(lines);
}