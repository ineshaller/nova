-- =====================================================================
--  NOVA — Migration 07 : recensement des formations scientifiques (PFE)
--
--  À exécuter APRÈS les migrations 02 à 06.
--  Supabase : SQL Editor → New query → coller ce fichier → Run.
--  Réexécutable sans risque.
--
--  Ce fichier prépare la table « formations » pour data/formations/programmes.json,
--  chargé par scripts/import-programmes.mjs (voir docs/IMPORT-PROGRAMMES.md) :
--   1. deux nouveaux types : « bachelor » (bachelor d'école d'ingénieurs) et
--      « autre » (DEUST, licence pro, DU, titres RNCP) ;
--   2. une nouvelle origine : source = 'recensement' ;
--   3. les colonnes remplies par l'import (inscription, commentaires, fiches
--      Parcoursup, spécialités, majeures, sources officielles…) ;
--   4. retire les formations de l'ancien import Onisep, que le recensement remplace
--      (elles feraient doublon), et les favoris qui pointaient vers elles.
--      Les 22 formations saisies à la main sont fusionnées ensuite par la migration 08.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Types de formation
-- ---------------------------------------------------------------------
alter table public.formations drop constraint if exists formations_type_check;
alter table public.formations add constraint formations_type_check
  check (type in ('ing','prepa','but','licence','bts','bachelor','autre'));

-- ---------------------------------------------------------------------
-- 2. Origine « recensement »
-- ---------------------------------------------------------------------
alter table public.formations drop constraint if exists formations_source_check;
alter table public.formations add constraint formations_source_check
  check (source in ('manuel','onisep','recensement'));

-- ---------------------------------------------------------------------
-- 3. Colonnes
-- ---------------------------------------------------------------------
alter table public.formations
  add column if not exists type_detail          text,                      -- « Cycle ingénieur post-bac (prépa intégrée…) »
  add column if not exists regions              text[] not null default '{}', -- toutes les régions des campus
  add column if not exists specialisations      text[] not null default '{}',
  add column if not exists majeures             jsonb,                     -- { statut, liste, remarque, sources }
  add column if not exists inscription          text,                      -- 'parcoursup' | 'hors_parcoursup' | 'a_verifier'
  add column if not exists inscription_libelle  text,
  add column if not exists apprentissage        boolean not null default false,
  add column if not exists commentaires         text[] not null default '{}',
  add column if not exists parcoursup_fiches    text[] not null default '{}',
  add column if not exists documents_officiels  text[] not null default '{}';

do $$ begin
  alter table public.formations add constraint formations_inscription_check
    check (inscription is null or inscription in ('parcoursup','hors_parcoursup','a_verifier'));
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 4. Remplacement de l'ancien import Onisep
-- ---------------------------------------------------------------------
delete from public.favorites
where item_type = 'formation'
  and item_id in (select id from public.formations where source = 'onisep');

delete from public.formations where source = 'onisep';
