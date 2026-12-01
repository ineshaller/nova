-- =====================================================================
--  NOVA — Migration 08 : fusion des formations saisies à la main
--                        dans le recensement des formations
--
--  À exécuter APRÈS la migration 07 ET après l'import du recensement
--  (npm run formations:import). Sinon le script s'arrête sans rien modifier.
--  Supabase : SQL Editor → New query → coller ce fichier → Run.
--  Réexécutable sans risque.
--
--  Les 22 fiches de seed.sql décrivaient une école entière (« EPF », « Groupe INSA »,
--  « Tous les BTS »…) alors que le recensement décrit chaque formation de chaque
--  établissement : elles faisaient doublon et n'avaient pas la même carte.
--  Ce fichier :
--   1. pose le badge rose « Action pour les filles » (colonne mixite) des anciennes
--      fiches sur la ou les fiches du recensement de la même école ;
--   2. reporte les favoris des inscrites sur la fiche correspondante ;
--   3. supprime les 22 fiches manuelles (source = 'manuel').
--
--  Le badge rose se modifie ensuite directement sur les fiches du recensement
--  (Supabase → Table Editor → formations → colonne mixite) : l'import ne l'écrase jamais,
--  et cette migration ne remplace pas un badge déjà rempli.
-- =====================================================================

do $$ begin
  if (select count(*) from public.formations where source = 'recensement') < 1000 then
    raise exception 'Le recensement n''est pas encore importé : lancez « npm run formations:import », puis relancez cette migration.';
  end if;
end $$;

-- Ancienne fiche manuelle → fiche(s) du recensement.
--   mixite : texte du badge rose (null = pas de badge)
--   fav    : fiche qui reçoit les favoris de l'ancienne fiche
drop table if exists pg_temp.fusion;
create temporary table fusion (manuel text, recensement text, fav boolean, mixite text);
insert into fusion values
  ('epf', 'epf--ingenieur_post_bac', true,
   '<b>ParityLab</b> : voie d''admission réservée aux candidates via Parcoursup, avec 100 places à la rentrée 2026. Également : stage de seconde « Dans la peau d''une ingénieure ».'),
  ('cs', 'centralesupelec--ingenieur_entree_bac2', true,
   '<b>Summer Camp</b> : école d''été pour des élèves de seconde sur le campus de Paris-Saclay, récompensée par le prix Ingénieuses 2022.'),
  ('ecn', 'ecole-centrale-de-nantes--ingenieur_entree_bac2', true,
   'Projet <b>« Ingénierie : pour un avenir au féminin »</b>, nommé au concours Ingénieuses 2026.'),
  ('ecl', 'ecole-centrale-lyon--ingenieur_post_bac', true,
   'Projet <b>« Des femmes et des sciences »</b>, mené avec un collège d''Écully dans le cadre du label Cap Ingénieuses.'),
  ('ecl', 'ecole-centrale-de-lyon--ingenieur_entree_bac2', false,
   'Projet <b>« Des femmes et des sciences »</b>, mené avec un collège d''Écully dans le cadre du label Cap Ingénieuses.'),
  ('cytech', 'cy-tech--ingenieur_post_bac', true,
   'Projet <b>« Ambitieuses Ingénieuses »</b>, nommé au concours Ingénieuses 2026.'),
  ('epita', 'epita--ingenieur_post_bac', true,
   'Projet <b>« 404Elles »</b> de l''association étudiante Epitrophi, récompensé par le prix Ingénieuses 2022.'),
  ('esilv', 'esilv--ingenieur_post_bac', true,
   'Partenariat <b>STEM4ALL</b> pour les parcours féminins en IA et cybersécurité ; école partenaire d''Elles bougent.'),
  ('junia', 'junia--ingenieur_post_bac', true,
   'Projet <b>« Mission Chronos »</b>, lauréat du prix lycéen Ingénieuses 2024.'),
  ('junia', 'junia-hei-et-isen--ingenieur_post_bac', false,
   'Projet <b>« Mission Chronos »</b>, lauréat du prix lycéen Ingénieuses 2024.'),
  ('junia', 'junia-isa--ingenieur_post_bac', false,
   'Projet <b>« Mission Chronos »</b>, lauréat du prix lycéen Ingénieuses 2024.'),
  ('enit', 'eni-de-tarbes--ingenieur_post_bac', true,
   'Projet étudiant récompensé par le <b>prix du projet le plus original</b> au concours Ingénieuses 2025.'),
  ('espci', 'ecole-superieure-de-physique-et-de-chimie-industrielles-de-l--ingenieur_entree_bac2', true,
   '<b>Semaine de découverte gratuite</b> des sciences expérimentales pour une vingtaine de lycéennes, pendant les vacances d''octobre.'),
  ('icam', 'icam--ingenieur_post_bac', true,
   '<b>30 à 40 % de filles</b> en première année à la rentrée 2025, selon les campus et les parcours.'),
  ('am', 'ecole-nationale-superieure-d-arts-et-metiers--ingenieur_entree_bac2', true,
   'Ouvre ses campus aux <b>collégiennes et lycéennes avec Elles bougent</b> pour faire découvrir ses formations et métiers.'),
  ('eseo', 'eseo--ingenieur_post_bac', true,
   '<b>Lauréate du concours Ingénieuses 2022</b> pour ses actions en faveur de la mixité.'),
  -- L'action citée est celle de Polytech Marseille : le badge ne va que sur cette école,
  -- et les favoris « Réseau Polytech » ne sont pas reportés (pas d'équivalent unique).
  ('polytech', 'polytech-marseille--ingenieur_post_bac', false,
   '<b>Polytech Marseille</b> : « Les ingénieuses du piano solaire », projet mené avec un collège marseillais.'),
  -- Écoles sans badge : seuls les favoris sont reportés
  ('insa', 'insa--ingenieur_post_bac', true, null),
  ('ginp', 'grenoble-inp--ingenieur_post_bac', true, null),
  ('utc',  'utc-universite-de-technologie-de-compiegne--ingenieur_post_bac', true, null),
  ('imta', 'institut-mines-telecom-ecole-nationale-superieure-mines-tele--ingenieur_entree_bac2', true, null);
-- Les fiches générales cpge, but, lic et bts n'ont pas d'équivalent : leurs favoris sont retirés.

-- 1. Badge rose (jamais à la place d'un badge déjà rempli par l'équipe)
update public.formations r
   set mixite = f.mixite
  from fusion f
 where r.id = f.recensement and f.mixite is not null and r.mixite is null;

-- 2. Favoris
insert into public.favorites (user_id, item_type, item_id, created_at)
select fa.user_id, 'formation', f.recensement, fa.created_at
  from public.favorites fa
  join fusion f on f.manuel = fa.item_id and f.fav
 where fa.item_type = 'formation'
   and exists (select 1 from public.formations r where r.id = f.recensement)
on conflict do nothing;

delete from public.favorites
 where item_type = 'formation'
   and item_id in (select id from public.formations where source = 'manuel');

-- 3. Suppression des fiches manuelles
delete from public.formations where source = 'manuel';

drop table if exists pg_temp.fusion;
