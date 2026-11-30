-- =====================================================================
--  NOVA — Migration 05 : logos des acteurs
--
--  À exécuter APRÈS migration-04. Supabase : SQL Editor → New query → Run.
--  Réexécutable sans risque.
--
--  logo_url : adresse d'une image (PNG, SVG, JPG…). Deux possibilités :
--    - une adresse complète : https://exemple.org/logo.png
--    - un fichier du projet placé dans public/logos/ : logos/elles-bougent.png
--  Si logo_url est vide, le site affiche l'icône du site officiel de l'acteur,
--  et à défaut ses initiales.
-- =====================================================================

alter table public.actors
  add column if not exists logo_url text;

-- Exemple pour définir un logo :
-- update public.actors set logo_url = 'logos/elles-bougent.png' where id = 'eb-0';
