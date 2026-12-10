# Vidéos de l'onglet Découverte

Les administratrices peuvent publier une vidéo sous forme de **fichier** ou de **lien YouTube / Vimeo**. Les
fichiers sont stockés dans le bucket `videos` de Supabase Storage.

| Offre Supabase | Taille max d'un fichier | Stockage total | Trafic inclus / mois |
|---|---|---|---|
| **Gratuite** (offre actuelle) | **50 Mo** | 1 Go | 5 Go |
| Pro | jusqu'à 1 Go avec les réglages de la section 2 | 100 Go | 250 Go |

**Sur l'offre gratuite, une vidéo plus lourde que 50 Mo se publie en lien YouTube** (en « non répertoriée » si
elle ne doit pas apparaître dans les recherches YouTube) **ou Vimeo**. Le formulaire refuse tout fichier de plus
de 50 Mo. La limite du formulaire se règle avec la variable `VITE_VIDEO_MAX_MB` (50 par défaut).

---

## 1. Comment se passe l'envoi

Le fichier part avec l'**envoi résumable** de Supabase (protocole TUS, bibliothèque `tus-js-client`), découpé
en morceaux de 6 Mo :
- une barre affiche la progression en pourcentage et en Mo ;
- en cas de coupure réseau, l'envoi réessaie tout seul ;
- si la page a été fermée ou rechargée, il suffit de **renvoyer le même fichier** : l'envoi reprend là où il
  s'était arrêté ;
- le navigateur prévient si on essaie de quitter la page pendant l'envoi ;
- la session est relue avant chaque morceau : un envoi qui dure plus d'une heure n'est pas coupé par
  l'expiration de la connexion.

L'image d'aperçu, plus légère, part avec l'envoi simple.

Le code est dans `src/lib/api.js` (`uploadResumable`, `addVideo`) et `src/pages/Discover.jsx` (`UploadForm`).

---

## 2. Passer à 1 Go (offre Pro uniquement)

Deux limites s'appliquent. Il faut relever **les deux**.

1. **La limite du bucket** : exécutez `supabase/migration-09-videos-1go.sql` dans le SQL Editor
   (Supabase → SQL Editor → New query → Run). Elle passe le bucket `videos` de 50 Mo à 1 Go.
2. **La limite globale du projet** : Supabase → **Project Settings → Storage** → « Upload file size limit »
   → mettez **1 GB**, puis enregistrez.
3. Dans Vercel (Settings → Environment Variables) et dans `.env`, ajoutez `VITE_VIDEO_MAX_MB=1024`, puis
   redéployez.

> ⚠ **Offre gratuite (Free)** : la limite globale ne peut pas dépasser **50 Mo**. Pour envoyer des vidéos de
> 1 Go, le projet doit être sur l'offre **Pro** (ou supérieure). Sans cela, l'envoi s'arrête avec le message
> « fichier trop lourd pour la configuration Supabase ».

---

## 3. Coût de la bande passante

Chaque lecture d'une vidéo est téléchargée depuis Supabase et compte dans le quota de trafic sortant
(*egress*) du projet. Une vidéo de 1 Go regardée en entier 100 fois représente environ 100 Go de trafic. Le
quota inclus dépend de l'offre : au-delà, le trafic est facturé.

Conseils :
- **compressez** les vidéos avant de les envoyer (MP4 H.264, 1080p ou 720p) : un témoignage de 5 minutes tient
  facilement sous 150 Mo sans perte visible ;
- pour les vidéos longues ou très regardées, préférez un **lien YouTube ou Vimeo**, qui ne consomme pas le
  quota de Supabase.

---

## 4. En cas de problème

| Message | Que faire |
|---|---|
| « fichier trop lourd pour la configuration Supabase » | Une des deux limites de la section 2 n'est pas relevée (ou le projet est sur l'offre gratuite). |
| « new row violates row-level security policy » | Le compte n'est pas administrateur (seules les admins peuvent envoyer des fichiers). |
| L'envoi s'arrête en cours de route | Renvoyez le même fichier depuis le même navigateur : il reprend où il s'était arrêté. |
| La vidéo ne se lit pas | Le format n'est pas lu par le navigateur (souvent un .mov en HEVC) : convertissez-la en MP4 H.264. |
