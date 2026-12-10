import { useState } from "react";
import { EventCard, PageHead } from "../components/Common.jsx";
import { useData } from "../context/DataContext.jsx";
import { CATS, MONTHS } from "../lib/constants.js";
import { capitalize, endOf, fmtDate, today, toDate } from "../lib/format.js";

const DOW = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const PER_DAY = 3;      // pastilles affichées par case
const PAGE = 30;        // cartes affichées sous le calendrier avant « Afficher plus »
const LONG_DAYS = 7;    // au-delà, l'événement va dans le bandeau « En cours ce mois-ci »

// Un programme de plusieurs mois (concours, mentorat…) remplirait toutes les cases :
// on le sort de la grille.
const isLong = (e) => (endOf(e) - toDate(e.start)) / 864e5 > LONG_DAYS;

export default function Calendar() {
  const { events } = useData();
  const t = today();
  const [month, setMonth] = useState(() => new Date(t.getFullYear(), t.getMonth(), 1));
  const [selected, setSelected] = useState(null); // un événement
  const [day, setDay] = useState(null);           // un jour
  const [shown, setShown] = useState(PAGE);
  const y = month.getFullYear(), m = month.getMonth();
  const reset = () => { setSelected(null); setDay(null); setShown(PAGE); };
  const shift = (n) => { setMonth(new Date(y, m + n, 1)); reset(); };

  const dated = events.filter((e) => e.status !== "year");
  const first = new Date(y, m, 1);
  const last = new Date(y, m + 1, 0);
  const offset = (first.getDay() + 6) % 7; // lundi en premier
  const days = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(y, m, 1 - offset + i);
    if (i % 7 === 0 && i >= 28 && d.getMonth() !== m) break;
    days.push(d);
  }
  const byStart = (a, b) => toDate(a.start) - toDate(b.start) || a.title.localeCompare(b.title, "fr");
  const inMonth = dated.filter((e) => toDate(e.start) <= last && endOf(e) >= first).sort(byStart);
  const longOnes = inMonth.filter(isLong);
  const short = inMonth.filter((e) => !isLong(e));
  const on = (d) => short.filter((e) => toDate(e.start) <= d && endOf(e) >= d);

  const pickDay = (d) => { setSelected(null); setShown(PAGE); setDay(day && d.getTime() === day.getTime() ? null : d); };
  const pickEvent = (ev, e) => { ev.stopPropagation(); setSelected(e); };

  const list = day ? on(day) : short;
  const title = day ? `Le ${fmtDate(day)} · ${list.length} événement${list.length > 1 ? "s" : ""}`
    : `Ce mois-ci · ${list.length} événement${list.length > 1 ? "s" : ""}`;

  return (
    <>
      <PageHead title="Calendrier">Vue mois par mois. Cliquez sur un jour pour voir ses événements, ou sur un événement pour voir sa fiche.</PageHead>
      <section style={{ paddingTop: 28 }}>
        <div className="wrap">
          <div className="cal-head">
            <h2>{capitalize(MONTHS[m])} <span>{y}</span></h2>
            <div className="cal-nav">
              <button onClick={() => shift(-1)} aria-label="Mois précédent">‹</button>
              <button className="today-btn" onClick={() => { setMonth(new Date(t.getFullYear(), t.getMonth(), 1)); reset(); }}>Aujourd'hui</button>
              <button onClick={() => shift(1)} aria-label="Mois suivant">›</button>
            </div>
          </div>
          <div className="cal-legend">
            {Object.values(CATS).map((c) => <span key={c.label} style={{ "--c": c.color, "--bg": c.bg }}>{c.label}</span>)}
          </div>

          {longOnes.length > 0 && (
            <div className="cal-long">
              <span className="label">En cours ce mois-ci</span>
              {longOnes.map((e) => (
                <button key={e.id} className="ev" style={{ "--c": CATS[e.cat]?.color, "--bg": CATS[e.cat]?.bg }} title={e.title} onClick={(ev) => pickEvent(ev, e)}>{e.title}</button>
              ))}
            </div>
          )}

          <div className="cal">
            {DOW.map((d) => <div key={d} className="dow">{d}</div>)}
            {days.map((d) => {
              const todays = on(d);
              const isSel = day && d.getTime() === day.getTime();
              const cls = `day ${d.getDay() % 6 === 0 ? "we" : ""} ${d.getMonth() !== m ? "out" : ""} ${d.getTime() === t.getTime() ? "today" : ""} ${isSel ? "sel" : ""} ${todays.length ? "has" : ""}`;
              return (
                <div key={d.toISOString()} className={cls} onClick={() => todays.length && pickDay(d)}
                  role={todays.length ? "button" : undefined} tabIndex={todays.length ? 0 : undefined}
                  onKeyDown={(k) => { if (todays.length && (k.key === "Enter" || k.key === " ")) { k.preventDefault(); pickDay(d); } }}
                  aria-label={todays.length ? `${fmtDate(d)} : ${todays.length} événement${todays.length > 1 ? "s" : ""}` : undefined}>
                  <span className="n">{d.getDate()}</span>
                  {todays.slice(0, PER_DAY).map((e) => (
                    <button key={e.id} className="ev" style={{ "--c": CATS[e.cat]?.color, "--bg": CATS[e.cat]?.bg }} title={e.title} onClick={(ev) => pickEvent(ev, e)}>{e.title}</button>
                  ))}
                  {todays.length > PER_DAY && <span className="note more-day">+{todays.length - PER_DAY} autres</span>}
                </div>
              );
            })}
          </div>

          <div className="cal-detail">
            {selected ? (
              <>
                <div className="month-title"><h3>Fiche</h3></div>
                <div className="grid"><EventCard e={selected} /></div>
                <p><button className="btn ghost" style={{ marginTop: 14 }} onClick={() => setSelected(null)}>← Retour à la liste</button></p>
              </>
            ) : list.length ? (
              <>
                <div className="month-title">
                  <h3>{title}</h3>
                  {day && <button className="btn ghost" onClick={() => setDay(null)}>Tout le mois</button>}
                </div>
                <div className="grid">{list.slice(0, shown).map((e) => <EventCard key={e.id} e={e} />)}</div>
                {list.length > shown && (
                  <div className="more"><button className="btn ghost" onClick={() => setShown(shown + PAGE)}>Afficher plus ({list.length - shown} restants)</button></div>
                )}
              </>
            ) : (
              <div className="empty">Aucun événement daté ce mois-ci.<br />Les programmes « toute l'année » sont dans l'onglet Agenda.</div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
