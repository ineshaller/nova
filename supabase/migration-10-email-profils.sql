-- =====================================================================
--  NOVA — Migration 10 : e-mail d'inscription dans la table « profiles »
--
--  À exécuter APRÈS la migration 03 (elle remplace handle_new_user()).
--  Supabase : SQL Editor → New query → coller ce fichier → Run.
--  Réexécutable sans risque.
--
--  Supabase garde déjà l'e-mail de chaque compte dans auth.users
--  (Authentication → Users). Ce fichier le recopie dans public.profiles,
--  à côté du prénom, du niveau, etc. :
--   1. ajoute la colonne profiles.email ;
--   2. la remplit à l'inscription (nouvelle version de handle_new_user) ;
--   3. la remplit pour les comptes déjà créés ;
--   4. la met à jour quand une personne change d'adresse e-mail.
--
--  Confidentialité : un profil n'est lisible que par la personne elle-même et
--  par les administratrices (règle « profil : lecture de son profil » de
--  schema.sql). L'e-mail n'est pas modifiable depuis le site : il suit
--  toujours celui du compte.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colonne
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists email text;

-- ---------------------------------------------------------------------
-- 2. Inscription : même fonction que la migration 03, plus l'e-mail
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  lvl   text  := coalesce(nullif(meta->>'niveau', ''), 'lyc');
  kind  text  := coalesce(nullif(meta->>'account_type', ''), 'perso');
  org   text  := left(trim(coalesce(meta->>'org_name', '')), 120);
  act   text  := nullif(meta->>'actor_id', '');
  site  text  := nullif(trim(coalesce(meta->>'website', '')), '');
begin
  if lvl  not in ('col','lyc','etu','pro') then lvl := 'lyc'; end if;
  if kind not in ('perso','acteur')        then kind := 'perso'; end if;

  insert into public.profiles (id, prenom, niveau, interets, ville, account_type, email)
  values (
    new.id,
    left(coalesce(meta->>'prenom', ''), 40),
    lvl,
    coalesce(array(
      select jsonb_array_elements_text(
        case when jsonb_typeof(meta->'interets') = 'array' then meta->'interets' else '[]'::jsonb end)
    ), '{}'),
    left(coalesce(meta->>'ville', ''), 60),
    kind,
    new.email
  );

  -- Compte acteur : on enregistre la demande (valeurs nettoyées pour ne
  -- jamais bloquer l'inscription sur une contrainte de la table).
  if kind = 'acteur' and char_length(org) >= 2 then
    if act is not null and not exists (select 1 from public.actors where id = act) then act := null; end if;
    if site is not null and site !~* '^https?://' then site := null; end if;
    insert into public.partner_requests (user_id, org_name, actor_id, role, website, message)
    values (
      new.id, org, act,
      left(trim(coalesce(meta->>'role', '')), 80),
      left(site, 500),
      left(trim(coalesce(meta->>'message', '')), 1000)
    );
  end if;

  return new;
end;
$$;

-- Le déclencheur on_auth_user_created (schema.sql) appelle déjà cette fonction.

-- ---------------------------------------------------------------------
-- 3. Comptes déjà créés
-- ---------------------------------------------------------------------
update public.profiles p
   set email = u.email
  from auth.users u
 where u.id = p.id and p.email is distinct from u.email;

-- ---------------------------------------------------------------------
-- 4. Changement d'adresse e-mail (après confirmation par la personne)
-- ---------------------------------------------------------------------
create or replace function public.sync_profile_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.sync_profile_email();
