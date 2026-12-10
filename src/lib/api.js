// Toutes les lectures / écritures dans la base Supabase passent par ce fichier.
// Les colonnes SQL (snake_case) sont converties au format utilisé par l'interface.
import { supabase } from "./supabase.js";

const check = ({ data, error }) => { if (error) throw error; return data; };

// ---------- Conversion base → interface ----------
const toEvent = (r) => ({
  id: r.id, start: r.start_date, end: r.end_date || null, title: r.title, org: r.org, place: r.place,
  cat: r.cat, pub: r.pub || [], status: r.status, desc: r.description, url: r.url,
  published: r.published, submittedBy: r.submitted_by, actorId: r.actor_id || null, source: r.source || "equipe",
  // Colonnes de la migration 06 (remplies par l'import des événements des acteurs)
  dateLabel: r.date_label || null, horaire: r.horaire || null,
  inscription: r.inscription || null, inscriptionUrl: r.inscription_url || null,
});
const toFormation = (r) => ({
  id: r.id, name: r.name, type: r.type, acces: r.acces || [], statut: r.statut, where: r.lieu,
  dom: r.domaines || [], desc: r.description, mix: r.mixite, url: r.url,
  school: r.etablissement || "", region: r.region || "", onisepUrl: r.onisep_url || null, source: r.source || "manuel",
  // Colonnes de la migration 07 (remplies par l'import du recensement des formations)
  regions: r.regions?.length ? r.regions : (r.region ? [r.region] : []),
  typeDetail: r.type_detail || null, specs: r.specialisations || [], majeures: r.majeures || null,
  inscription: r.inscription || null, inscriptionLabel: r.inscription_libelle || null,
  apprentissage: !!r.apprentissage, comments: r.commentaires || [],
  fiches: r.parcoursup_fiches || [], docs: r.documents_officiels || [],
});
const toActor = (r) => ({
  id: r.id, name: r.name, key: r.match_key, ini: r.initials, url: r.url, pub: r.pub || [], desc: r.description,
  partner: !!r.partner, autoPublish: r.auto_publish !== false,
  // Colonnes de la migration 04 (valeurs par défaut si elle n'est pas encore passée)
  kind: r.kind || "asso", scope: r.scope || "france", approaches: r.approaches || [],
  programmes: r.programmes || "", takeaway: r.takeaway || "",
  logo: r.logo_url || null, // migration 05
});
const publicUrl = (path) => (path ? supabase.storage.from("videos").getPublicUrl(path).data.publicUrl : null);
const toVideo = (r) => ({
  id: r.id, title: r.title, person: r.person, role: r.role, domain: r.domain, org: r.org, desc: r.description,
  filePath: r.file_path, posterPath: r.poster_path, file: publicUrl(r.file_path), poster: publicUrl(r.poster_path), link: r.link,
});

// ---------- Contenu ----------
// L'import des acteurs ajoute plusieurs centaines d'événements : lecture par paquets
// (Supabase ne renvoie que 1000 lignes par requête).
export async function fetchEvents() {
  const PAGE = 1000;
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const rows = check(await supabase.from("events").select("*")
      .order("start_date", { ascending: true }).order("id", { ascending: true })
      .range(from, from + PAGE - 1));
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  return all.map(toEvent);
}
// Les formations importées se comptent en milliers : Supabase ne renvoie que 1000 lignes
// par requête, on les lit donc par paquets. « * » plutôt qu'une liste de colonnes : le
// site fonctionne ainsi avant comme après la migration 07.
export async function fetchFormations() {
  const PAGE = 1000;
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const rows = check(await supabase.from("formations").select("*")
      .order("sort", { ascending: true }).order("name", { ascending: true }).order("id", { ascending: true })
      .range(from, from + PAGE - 1));
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  return all.map(toFormation);
}
export async function fetchActors() {
  return check(await supabase.from("actors").select("*").order("sort", { ascending: true })).map(toActor);
}
export async function fetchVideos() {
  return check(await supabase.from("videos").select("*").order("created_at", { ascending: false })).map(toVideo);
}

// ---------- Propositions d'événements ----------
export async function proposeEvent(userId, f) {
  const row = {
    start_date: f.start, end_date: f.end || null, title: f.title, org: f.org, place: f.place || "Lieu à préciser",
    cat: f.cat, pub: [f.pub], status: "prop", description: f.desc || "", url: f.url || null,
    published: false, submitted_by: userId, source: "proposition",
  };
  return toEvent(check(await supabase.from("events").insert(row).select().single()));
}
// Une proposition validée passe en « date confirmée » ; un brouillon d'association garde son statut.
export async function approveEvent(e) {
  const patch = { published: true, ...(e.status === "prop" ? { status: "ok" } : {}) };
  check(await supabase.from("events").update(patch).eq("id", e.id));
}

// ---------- Événements saisis par l'équipe ou par une association partenaire ----------
// f : valeurs du formulaire (voir components/EventForm.jsx)
const eventRow = (f) => ({
  start_date: f.start, end_date: f.end || null, title: f.title, org: f.org || "", place: f.place || "Lieu à préciser",
  cat: f.cat, pub: f.pub, status: f.status, description: f.desc || "", url: f.url || null,
});
// Équipe Nova (admin) : publié directement ou gardé en brouillon
export async function createTeamEvent(userId, f) {
  const row = { ...eventRow(f), actor_id: f.actorId || null, published: !!f.publish, source: "equipe", submitted_by: userId };
  return toEvent(check(await supabase.from("events").insert(row).select().single()));
}
export async function updateTeamEvent(id, f) {
  const row = { ...eventRow(f), actor_id: f.actorId || null, published: !!f.publish };
  return toEvent(check(await supabase.from("events").update(row).eq("id", id).select().single()));
}
// Association partenaire : publié directement si l'association est en « publication directe »,
// sinon en attente de relecture par l'équipe.
export async function createPartnerEvent(userId, partner, f) {
  const row = { ...eventRow(f), actor_id: partner.actorId, published: partner.autoPublish, source: "partenaire", submitted_by: userId };
  return toEvent(check(await supabase.from("events").insert(row).select().single()));
}
export async function updatePartnerEvent(id, partner, f) {
  const row = { ...eventRow(f), published: partner.autoPublish };
  return toEvent(check(await supabase.from("events").update(row).eq("id", id).select().single()));
}
export async function deleteEvent(id) {
  check(await supabase.from("events").delete().eq("id", id));
}

// ---------- Partenariats associations ----------
// Association de la personne connectée (null si elle n'est pas partenaire)
export async function fetchMyPartnership(userId) {
  const rows = check(await supabase.from("partner_members").select("actor_id, actors(name, auto_publish)").eq("user_id", userId));
  const r = rows[0];
  return r ? { actorId: r.actor_id, actorName: r.actors?.name || r.actor_id, autoPublish: r.actors?.auto_publish !== false } : null;
}
export async function fetchMyPartnerRequests() {
  return check(await supabase.from("partner_requests").select("*").order("created_at", { ascending: false }));
}
export async function requestPartnership(f) {
  const row = { org_name: f.orgName, actor_id: f.actorId || null, role: f.role || "", website: f.website || null, message: f.message || "" };
  check(await supabase.from("partner_requests").insert(row));
}
// Admin
export async function adminListPartnerRequests() {
  return check(await supabase.rpc("admin_list_partner_requests"));
}
export async function adminAcceptRequest(requestId, actorId) {
  check(await supabase.rpc("admin_accept_partner_request", { p_request: requestId, p_actor: actorId }));
}
export async function adminRefuseRequest(requestId, adminId) {
  check(await supabase.from("partner_requests")
    .update({ status: "refused", decided_at: new Date().toISOString(), decided_by: adminId }).eq("id", requestId));
}
export async function adminListPartners() {
  return check(await supabase.rpc("admin_list_partners"));
}
export async function adminAddPartnerByEmail(email, actorId) {
  check(await supabase.rpc("admin_add_partner_by_email", { p_email: email, p_actor: actorId }));
}
export async function adminRemovePartner(userId) {
  check(await supabase.from("partner_members").delete().eq("user_id", userId));
}
// Membres : e-mail masqué par la base (migration 11)
export async function adminListMembers() {
  return check(await supabase.rpc("admin_list_members"));
}
export async function adminSetAdmin(userId, value) {
  check(await supabase.rpc("admin_set_admin", { p_user: userId, p_value: value }));
}
export async function adminSetAutoPublish(actorId, value) {
  check(await supabase.from("actors").update({ auto_publish: value }).eq("id", actorId));
}
export async function adminCreateActor(f) {
  const base = f.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const initials = f.name.split(/[\s&-]+/).filter(Boolean).map((w) => w[0].toUpperCase()).join("").slice(0, 3);
  const row = {
    id: `${base || "asso"}-${Date.now().toString(36).slice(-4)}`, name: f.name, match_key: f.name, initials,
    url: f.url || null, pub: f.pub || [], description: f.desc || "", sort: 500,
  };
  return toActor(check(await supabase.from("actors").insert(row).select().single()));
}

// ---------- Vidéos (admin) ----------
// Les vidéos (jusqu'à 1 Go) passent par l'envoi « résumable » de Supabase (protocole TUS) :
// le fichier part en morceaux de 6 Mo, la progression est suivie, et une coupure réseau
// ne fait pas tout recommencer. L'envoi simple n'est fiable que pour les petits fichiers
// (images d'aperçu).
const storagePath = (blob) => {
  const ext = (blob.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${crypto.randomUUID()}.${ext}`;
};

async function uploadResumable(bucket, path, file, onProgress) {
  const { Upload } = await import("tus-js-client"); // chargé seulement quand une admin envoie une vidéo
  const endpoint = `${import.meta.env.VITE_SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/upload/resumable`;
  const apikey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
  let finalPath = path;
  await new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      chunkSize: 6 * 1024 * 1024, // imposé par Supabase : exactement 6 Mo
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      headers: { apikey, "x-upsert": "false" },
      metadata: { bucketName: bucket, objectName: path, contentType: file.type || "video/mp4", cacheControl: "3600" },
      // Un envoi de 1 Go peut durer plus longtemps que la validité du jeton de connexion (1 h) :
      // on relit la session avant chaque morceau, Supabase la renouvelle au besoin.
      onBeforeRequest: async (req) => {
        const { data } = await supabase.auth.getSession();
        if (data.session) req.setHeader("authorization", `Bearer ${data.session.access_token}`);
      },
      onProgress: (sent, total) => onProgress?.(total ? sent / total : 0),
      onSuccess: resolve,
      onError: (e) => {
        const body = e.originalResponse?.getBody?.() || "";
        const status = e.originalResponse?.getStatus?.();
        if (status === 413 || /maximum allowed size|exceeded|too large/i.test(body)) {
          reject(new Error("fichier trop lourd pour la configuration Supabase (voir docs/VIDEOS.md)."));
        } else reject(new Error(body || e.message));
      },
    });
    // Reprend un envoi interrompu du même fichier (page rechargée, coupure réseau).
    // Le fichier garde alors le nom choisi lors du premier essai.
    upload.findPreviousUploads().then((previous) => {
      const prev = previous.find((p) => p.metadata?.bucketName === bucket && p.metadata?.objectName);
      if (prev) {
        finalPath = prev.metadata.objectName;
        upload.options.metadata = { ...upload.options.metadata, objectName: finalPath };
        upload.resumeFromPreviousUpload(prev);
      }
      upload.start();
    }, reject);
  });
  return finalPath;
}

export async function addVideo(userId, f, file, poster, onProgress) {
  const up = async (blob) => {
    const path = storagePath(blob);
    check(await supabase.storage.from("videos").upload(path, blob, { contentType: blob.type, upsert: false }));
    return path;
  };
  const file_path = file ? await uploadResumable("videos", storagePath(file), file, onProgress) : null;
  const poster_path = poster ? await up(poster) : null;
  const row = {
    title: f.title, person: f.person, role: f.role, domain: f.domain || null, org: f.org || "",
    description: f.desc || "", file_path, poster_path, link: file ? null : f.link, created_by: userId,
  };
  return toVideo(check(await supabase.from("videos").insert(row).select().single()));
}
export async function deleteVideo(v) {
  check(await supabase.from("videos").delete().eq("id", v.id));
  const paths = [v.filePath, v.posterPath].filter(Boolean);
  if (paths.length) await supabase.storage.from("videos").remove(paths);
}

// ---------- Compte ----------
export async function fetchProfile(userId) {
  return check(await supabase.from("profiles").select("*").eq("id", userId).single());
}
export async function updateProfile(userId, f) {
  const row = { prenom: f.prenom, niveau: f.niveau, interets: f.interets, ville: f.ville, updated_at: new Date().toISOString() };
  if (f.nom !== undefined) row.nom = f.nom; // colonne ajoutée par la migration 11
  return check(await supabase.from("profiles").update(row).eq("id", userId).select().single());
}
export async function deleteMyAccount() {
  check(await supabase.rpc("delete_my_account"));
}

// ---------- Favoris ----------
export async function fetchFavorites() {
  return check(await supabase.from("favorites").select("item_type,item_id")).map((r) => `${r.item_type}:${r.item_id}`);
}
export async function addFavorite(userId, type, id) {
  check(await supabase.from("favorites").insert({ user_id: userId, item_type: type, item_id: id }));
}
export async function removeFavorite(userId, type, id) {
  check(await supabase.from("favorites").delete().match({ user_id: userId, item_type: type, item_id: id }));
}
