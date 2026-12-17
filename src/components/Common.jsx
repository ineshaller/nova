// Petits composants réutilisés partout : en-tête, pied de page, favoris, cartes.
import { useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { useUI } from "../context/UIContext.jsx";
import { ACCES, CATS, DOMAINS, FTYPES, INSCRIPTIONS, MSHORT, PUBS, ROLES, STATUS } from "../lib/constants.js";
import { downloadIcs, fmtWhen, isPast, safeBold, toDate } from "../lib/format.js";
/* ---------------- En-tête ---------------- */
const NAV = [
  ["accueil", "Accueil"], ["agenda", "Agenda"], ["calendrier", "Calendrier"], ["formations", "Formations"],
  ["decouverte", "Découverte"], ["acteurs", "Acteurs"], ["a-propos", "À propos"],
];

export function Header() {
  const { tab } = useUI();
  const { profile } = useAuth();
  return (
    <header className="top">
      <div className="wrap">
        <a className="brand" href="#accueil" aria-label="Nova, accueil"><img src="./logo-nova.png" alt="Nova" /></a>
        <nav className="main" aria-label="Onglets">
          {NAV.map(([id, label]) => (
            <a key={id} href={`#${id}`} className={tab === id ? "active" : ""}>{label}</a>
          ))}
          <a href="#compte" className={`cta acc ${tab === "compte" ? "active" : ""}`}>
            {profile ? (<><span className="av">{(profile.prenom || "N")[0].toUpperCase()}</span><span>{profile.prenom || "Mon compte"}</span></>) : "Mon compte"}
          </a>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <img src="./logo-nova.png" alt="Nova" />
        <a href="#proposer" style={{ fontWeight: 600, textDecoration: "none" }}>Proposer un événement</a>
        <span>Événements : sites officiels des organisateurs et associations partenaires. Les dates estimées sont indicatives.
          Formations : open data Parcoursup, arrêtés officiels et sites des écoles.</span>
      </div>
    </footer>
  );
}

export function PageHead({ title, children, action }) {
  const { tab } = useUI(); // chaque page a sa teinte pastel
  return (
    <div className={`page-head ph-${tab}`}><div className="wrap">
      <div className="sec-head" style={{ margin: 0 }}><h1>{title}</h1>{action}</div>
      {children && <p>{children}</p>}
    </div></div>
  );
}

export function SearchBox({ value, onChange, placeholder, label }) {
  return (
    <div className="search">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />
    </div>
  );
}

/* ---------------- Bouton favori ---------------- */
export function FavButton({ type, id, style }) {
  const { user, isFav, toggleFav } = useAuth();
  const { confirm, go, toast } = useUI();
  const on = user && isFav(type, id);
  const click = async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!user) {
      if (await confirm("Gardez vos favoris", "Créez votre compte Nova pour enregistrer vos événements, formations et vidéos préférés et les retrouver sur tous vos appareils.", "Créer mon compte")) go("compte");
      return;
    }
    try { toast((await toggleFav(type, id)) ? "Ajouté aux favoris ♥" : "Retiré des favoris"); }
    catch { toast("Enregistrement impossible, réessayez"); }
  };
  const label = on ? "Retirer des favoris" : "Ajouter aux favoris";
  return (
    <button className={`fav ${on ? "on" : ""}`} onClick={click} aria-pressed={!!on} aria-label={label} title={label} style={style}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.6 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" /></svg>
    </button>
  );
}

/* ---------------- Carte événement ---------------- */
export function EventCard({ e, noFav, children }) {
  const { toast } = useUI();
  const c = CATS[e.cat] || CATS.rencontre;
  const a = toDate(e.start);
  const st = STATUS[e.status] || STATUS.ok;
  const past = isPast(e);
  const copy = async () => {
    const signup = !past && e.inscription ? `\nInscription : ${e.inscription}` : "";
    const txt = `${e.title}\n${fmtWhen(e)} — ${e.place}\n${e.org}\n${e.desc}${signup}${e.url ? "\n" + e.url : ""}\n(via Nova)`;
    try { await navigator.clipboard.writeText(txt); toast("Infos copiées"); } catch { toast("Copie impossible dans ce navigateur"); }
  };
  return (
    <article className={`card ${past ? "past" : ""}`}>
      {!noFav && <FavButton type="event" id={e.id} />}
      {e.status === "year"
        ? <div className="dateb year"><b>Année</b><span>{String(a.getFullYear()).slice(2)}–{String(a.getFullYear() + 1).slice(2)}</span></div>
        : <div className="dateb" style={{ background: c.bg, color: c.color }}><b>{a.getDate()}</b><span>{MSHORT[a.getMonth()]}</span></div>}
      <div className="cbody">
        <div className="cat" style={{ color: c.color }}><span className="dot" style={{ width: 7, height: 7, borderRadius: "50%", background: c.color }} />{c.label}</div>
        <h4>{e.title}</h4>
        <div className="org">{fmtWhen(e)} · {e.place}</div>
        <div className="org">{e.org}</div>
        {e.desc && <p className="desc">{e.desc}</p>}
        {!past && e.inscription && <p className="signup"><b>Inscription :</b> {e.inscription}</p>}
        <div className="tags">
          <span className={`status ${st[0]}`}>{st[1]}</span>
          {e.source === "partenaire" && <span className="tag partner-tag" title="Événement publié directement par l'association partenaire">✓ Publié par l'association</span>}
          {e.pub.map((p) => <span key={p} className="tag">{PUBS[p] || p}</span>)}
        </div>
        <div className="actions">
          {e.url && <a className="go" href={e.url} target="_blank" rel="noopener noreferrer">Site officiel ↗</a>}
          {!past && e.inscriptionUrl && <a className="go" href={e.inscriptionUrl} target="_blank" rel="noopener noreferrer">S'inscrire ↗</a>}
          <button onClick={copy}>Copier l'info</button>
          {!past && e.status !== "year" && <button onClick={() => downloadIcs(e)}>Ajouter à mon agenda</button>}
        </div>
        {children}
      </div>
    </article>
  );
}

/* ---------------- Carte formation ---------------- */
// Numéro de la formation Parcoursup (g_ta_cod) lu dans le lien de la fiche
const ficheCode = (url) => url.match(/g_ta_cod=(\d+)/)?.[1] || "";
const ext = { target: "_blank", rel: "noopener noreferrer" };
const capFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Une seule structure pour toutes les formations, toujours dans cet ordre :
//   type · accès / nom de la formation / 🏫 établissement / 📍 lieu / pastilles d'inscription /
//   description / badge rose / domaines / blocs dépliables / boutons / sources.
// Une ligne sans donnée est simplement omise : l'ordre ne change jamais.
export function SchoolCard({ f }) {
  const m = f.majeures;
  const majeures = m?.liste?.length ? m : null;
  // Spécialités : listées sous le nom de la formation quand celui-ci ne les contient pas
  // (« Diplôme d'ingénieur – 3 spécialités » devient « Diplôme d'ingénieur » + la liste)
  const specs = f.specs.filter((s) => !f.name.includes(s) && !s.startsWith("Titre d'ingénieur généraliste"));
  const formation = specs.length
    ? f.name.replace(/ – (généraliste et )?\d+ spécialités?$/, (_, g) => (g ? " généraliste" : ""))
    : f.name;
  const SPECS_VISIBLES = 4;
  // Le détail de l'inscription hors Parcoursup (concours, dossier…) ouvre la liste des commentaires
  const comments = [
    f.inscription === "hors_parcoursup" && f.inscriptionLabel && `Inscription : ${f.inscriptionLabel}`,
    ...f.comments,
  ].filter(Boolean);
  const sources = [f.fiches.length > 0 && "Parcoursup 2026 (open data MESR)", ...f.docs].filter(Boolean);
  return (
    <article className="school">
      <FavButton type="formation" id={f.id} />
      <div className="kind">{[FTYPES[f.type], f.acces.map((a) => ACCES[a] || a).join(" ou ")].filter(Boolean).join(" · ")}</div>
      <h4>{f.school || f.name}</h4>
      {f.school && (
        <div className="formation">
          <div className="formation-name">{formation}</div>
          {specs.length > 0 && (
            <ul className="specs">
              {specs.slice(0, SPECS_VISIBLES).map((s) => <li key={s}>{capFirst(s)}</li>)}
              {specs.length > SPECS_VISIBLES && (
                <li className="specs-more">
                  <details>
                    <summary>+ {specs.length - SPECS_VISIBLES} autre{specs.length - SPECS_VISIBLES > 1 ? "s" : ""}</summary>
                    <ul className="specs">{specs.slice(SPECS_VISIBLES).map((s) => <li key={s}>{capFirst(s)}</li>)}</ul>
                  </details>
                </li>
              )}
            </ul>
          )}
        </div>
      )}
      {f.where && <div className="where">📍 {f.where}</div>}
      {(f.inscription || f.apprentissage) && (
        <div className="insc-row">
          {f.inscription && (
            <span className={`insc insc-${f.inscription}`} title={f.inscriptionLabel || undefined}>
              {f.inscription === "a_verifier" ? "⚠ " : ""}{INSCRIPTIONS[f.inscription] || f.inscriptionLabel}
            </span>
          )}
          {f.apprentissage && <span className="insc">Apprentissage possible</span>}
        </div>
      )}
      {f.desc && <p>{f.desc}</p>}
      {f.mix && <div className="mix">♀ <span dangerouslySetInnerHTML={{ __html: safeBold(f.mix) }} /></div>}
      {f.dom.length > 0 && <div className="tags">{f.dom.map((k) => <span key={k} className={`tag d-${k}`}>{DOMAINS[k] || k}</span>)}</div>}

      <div className="school-foot">
      {majeures && (
        <details className="more-info">
          <summary>{majeures.statut === "aucune_majeure" ? "Parcours" : `Majeures / options (${majeures.liste.length})`}</summary>
          {majeures.statut === "a_verifier" && <div className="warn">⚠ Liste partielle ou issue d'une source secondaire : à vérifier sur le site de l'école.</div>}
          <ul>{majeures.liste.map((s) => <li key={s}>{s}</li>)}</ul>
          {majeures.remarque && <div className="note">{majeures.remarque}</div>}
        </details>
      )}
      {comments.length > 0 && (
        <details className="more-info">
          <summary>Commentaires</summary>
          <ul>{comments.map((c) => <li key={c}>{c}</li>)}</ul>
        </details>
      )}
      {f.fiches.length > 1 && (
        <details className="more-info">
          <summary>{f.fiches.length} fiches Parcoursup</summary>
          <ul className="fiches">{f.fiches.map((u) => <li key={u}><a href={u} {...ext}>Formation n° {ficheCode(u)} ↗</a></li>)}</ul>
        </details>
      )}

      {(f.url || f.fiches.length === 1) && (
        <div className="actions">
          {f.url && <a className="go" href={f.url} {...ext}>Site de la formation ↗</a>}
          {f.fiches.length === 1 && <a className={f.url ? "" : "go"} href={f.fiches[0]} {...ext}>Fiche Parcoursup ↗</a>}
        </div>
      )}
      {sources.length > 0 && <div className="src">Sources : {sources.join(" · ")}</div>}
      </div>
    </article>
  );
}

/* ---------------- Carte vidéo ---------------- */
// Le lecteur prend le format réel de la vidéo (portrait, paysage, carré), lu dans ses
// métadonnées : une vidéo n'est jamais recadrée. 16:9 en attendant le chargement.
export function VideoCard({ v, onDelete }) {
  const [ratio, setRatio] = useState(null);
  const onMeta = (e) => {
    const { videoWidth: w, videoHeight: h } = e.currentTarget;
    if (w && h) setRatio(w / h);
  };
  return (
    <article className="vcard">
      {v.file
        ? <video controls preload="metadata" playsInline poster={v.poster || undefined} src={v.file}
            onLoadedMetadata={onMeta} className={ratio && ratio < 1 ? "portrait" : undefined}
            style={ratio ? { aspectRatio: String(ratio) } : undefined} />
        : <a className="linkthumb" href={v.link} target="_blank" rel="noopener noreferrer"><span className="play">▶</span>Regarder la vidéo ↗</a>}
      <div className="vb">
        <div className="role">{ROLES[v.role] || "Témoignage"}{v.domain && DOMAINS[v.domain] ? ` · ${DOMAINS[v.domain]}` : ""}</div>
        <h4>{v.title}</h4>
        <div className="who">{v.person}{v.org ? ` · ${v.org}` : ""}</div>
        {v.desc && <p>{v.desc}</p>}
        {onDelete && <div className="actions"><button className="del" onClick={() => onDelete(v)}>Supprimer</button></div>}
      </div>
      <FavButton type="video" id={v.id} />
    </article>
  );
}

export const Empty = ({ children }) => <div className="empty">{children}</div>;
