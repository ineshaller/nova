-- =====================================================================
--  NOVA — Migration 09 : vidéos jusqu'à 1 Go (onglet Découverte)
--
--  ⚠ RÉSERVÉE À L'OFFRE PRO DE SUPABASE. Sur l'offre gratuite, ne l'exécutez pas :
--  les fichiers restent plafonnés à 50 Mo quoi qu'il arrive.
--
--  Supabase : SQL Editor → New query → coller ce fichier → Run.
--  Réexécutable sans risque.
--
--  Relève la taille maximale d'un fichier du bucket « videos » de 50 Mo à 1 Go.
--
--  ⚠ Cela ne suffit pas : Supabase applique aussi une limite globale au projet
--  (Project Settings → Storage → « Upload file size limit »), qui doit être
--  au moins égale à 1 GB. Sur l'offre gratuite, cette limite ne peut pas
--  dépasser 50 Mo : il faut l'offre Pro. Voir docs/VIDEOS.md.
-- =====================================================================

update storage.buckets
   set file_size_limit = 1073741824   -- 1 Go
 where id = 'videos';
