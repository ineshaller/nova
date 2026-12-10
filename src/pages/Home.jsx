import { useEffect, useState } from "react";
import { EventCard } from "../components/Common.jsx";
import { useData } from "../context/DataContext.jsx";
import { useUI } from "../context/UIContext.jsx";
import { CATS, MSHORT } from "../lib/constants.js";
import { fmtWhen, isPast, toDate, today } from "../lib/format.js";

// « Aujourd'hui », « Demain », « Dans 12 jours »…
function countdown(e, now) {
  const start = toDate(e.start);
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((new Date(start.getFullYear(), start.getMonth(), start.getDate()) - d0) / 864e5);
  if (days <= 0) return "Aujourd'hui";
  if (days === 1) return "Demain";
  return `Dans ${days} jours`;
}

function NextEvent({ e }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  if (!e) return <aside className="next"><span className="next-label">Prochain rendez-vous</span><h3>De nouveaux événements arrivent bientôt.</h3></aside>;
  const a = toDate(e.start);
  return (
    <aside className="next" aria-live="polite">
      <span className="sticker">{countdown(e, now)}</span>
      <span className="next-label">Prochain rendez-vous</span>
      <div className="next-date"><b>{a.getDate()}</b><span>{MSHORT[a.getMonth()]}</span></div>
      <h3>{e.title}</h3>
      <div className="meta">{fmtWhen(e)}{e.place ? ` · ${e.place}` : ""}</div>
      <div className="meta">{e.org}</div>
      {e.url && <a href={e.url} target="_blank" rel="noopener noreferrer">Voir le site officiel</a>}
    </aside>
  );
}

export default function Home() {
  const { events } = useData();
  const { setAgendaFilter } = useUI();
  const up = events.filter((e) => !isPast(e));
  const dated = up.filter((e) => e.status !== "year").sort((a, b) => toDate(a.start) - toDate(b.start));
  const coming = dated.filter((e) => toDate(e.start) >= today()); // pas ceux déjà commencés
  const next = coming[0];
  const orgs = new Set(events.flatMap((e) => e.org.split(" · ")));

  return (
    <>
      <div className="hero">
        <div className="wrap">
          <div>
            <h1>Tous les rendez-vous pour <mark>oser les sciences</mark> au même endroit.</h1>
            <p className="lead">Journées mondiales, rencontres avec des chercheuses, concours, forums emploi… On rassemble ici les événements pour les filles et les femmes en sciences et en ingénierie, du collège à la recherche.</p>
            <div className="hero-actions">
              <a className="btn primary" href="#agenda">Voir l'agenda</a>
              <a className="btn ghost" href="#proposer">Signaler un événement</a>
            </div>
          </div>
          <NextEvent e={next} />
        </div>
      </div>

      <div className="stats-band">
        <div className="wrap">
          <div><b>{up.length}</b><span>événements à venir</span></div>
          <div><b>{orgs.size}</b><span>organisatrices et organismes</span></div>
          <div><b>5</b><span>publics, du collège à la recherche</span></div>
        </div>
      </div>

      <section>
        <div className="wrap">
          <div className="sec-head"><div><h2>Explorer par type</h2><p>Cinq familles d'événements. Cliquez pour filtrer l'agenda.</p></div></div>
          <div className="quick">
            {Object.entries(CATS).map(([k, c]) => (
              <a key={k} href="#agenda" style={{ "--c": c.color, "--bg": c.bg }} onClick={() => setAgendaFilter({ when: "up", cats: [k], pub: "", q: "", org: "" })}>
                <b>{up.filter((e) => e.cat === k).length}</b><span>{c.label}</span>
              </a>
            ))}
          </div>
        </div>
      </section>

      <section style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="sec-head"><div><h2>Bientôt</h2><p>Les trois prochains rendez-vous de l'agenda.</p></div><a className="link-more" href="#agenda">Tout l'agenda</a></div>
          <div className="grid">{coming.slice(0, 3).map((e) => <EventCard key={e.id} e={e} />)}</div>
        </div>
      </section>
    </>
  );
}
