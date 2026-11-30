-- =====================================================================
--  NOVA — Migration 06 : import des événements des acteurs (relevé CSV)
--
--  À exécuter APRÈS les migrations 02 à 05.
--  Supabase : SQL Editor → New query → coller ce fichier → Run.
--  Réexécutable sans risque.
--
--  Ce fichier :
--   1. accepte une nouvelle origine d'événement : source = 'import'
--      (événements chargés par scripts/import-evenements.mjs) ;
--   2. ajoute les colonnes remplies par l'import :
--        date_label      : date telle qu'écrite dans le relevé quand elle n'est pas
--                          précise (« Mi-mars 2027 », « 05/11, 24/11 et 26/11/2026 »)
--        horaire         : « 10h00–17h00 »
--        inscription     : consigne et date limite d'inscription
--        inscription_url : lien d'inscription, s'il diffère du lien de l'événement
--        source_file     : fichier CSV d'origine
--        last_seen       : date du dernier import (sert au nettoyage --prune)
--   3. retire les événements saisis à la main que le relevé remplace
--      (mêmes rendez-vous, désormais datés et détaillés par l'import).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Origine « import »
-- ---------------------------------------------------------------------
alter table public.events drop constraint if exists events_source_check;
alter table public.events add constraint events_source_check
  check (source in ('equipe','proposition','partenaire','import'));

-- ---------------------------------------------------------------------
-- 2. Colonnes
-- ---------------------------------------------------------------------
alter table public.events
  add column if not exists date_label      text,
  add column if not exists horaire         text,
  add column if not exists inscription     text,
  add column if not exists inscription_url text,
  add column if not exists source_file     text,
  add column if not exists last_seen       timestamptz;

create index if not exists events_source_seen_idx on public.events (source, last_seen);

-- ---------------------------------------------------------------------
-- 3. Événements de seed.sql remplacés par le relevé
--    (les journées mondiales, la Fête de la science, le Prix Irène Joliot-Curie,
--     les Journées Filles, maths et informatique et les éditions passées restent)
-- ---------------------------------------------------------------------
delete from public.events
where source = 'equipe'
  and id in (
    'sdi26',   -- Semaine de l'industrie avec Elles bougent
    'ebo26',   -- Elles bougent pour l'orientation
    'rjmi',    -- RJMI (remplacé par les éditions ENS Paris, ENS Rennes, ENSTA)
    'ing27c',  -- Ingénieuses 2027 : appel à projets
    'ing27',   -- Cérémonie Ingénieuses 2027
    'frcf27',  -- Forum Réseaux & Carrières au Féminin 2027
    'fwis26',  -- Prix Jeunes Talents France 2026 L'Oréal-UNESCO
    'fwis27c', -- Prix Jeunes Talents France 2027 : appel à candidatures
    'fwisi27', -- Prix internationaux L'Oréal-UNESCO 2027
    'smf27'    -- Sciences, un métier de femmes ! ENS de Lyon 2027
  );

-- Les favoris qui pointaient vers ces événements ne servent plus
delete from public.favorites
where item_type = 'event'
  and item_id in ('sdi26','ebo26','rjmi','ing27c','ing27','frcf27','fwis26','fwis27c','fwisi27','smf27');
