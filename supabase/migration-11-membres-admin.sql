-- =====================================================================
--  NOVA — Migration 11 : onglet « Membres » pour les administratrices
--
--  À exécuter APRÈS la migration 10 (elle remplace à nouveau handle_new_user()).
--  Supabase : SQL Editor → New query → coller ce fichier → Run.
--  Réexécutable sans risque.
--
--   1. ajoute un champ « nom » (facultatif) aux profils ;
--   2. l'enregistre à l'inscription ;
--   3. admin_list_members() : liste des membres avec l'e-mail MASQUÉ
--      (ex. a.......3@gmail.com) : l'adresse complète ne quitte pas la base ;
--   4. admin_set_admin() : donner / retirer le statut admin depuis le site.
--      Garde-fous : on ne peut pas se retirer soi-même le statut, et il reste
--      toujours au moins une administratrice.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colonne « nom » (modifiable par la personne, comme le prénom)
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists nom text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_nom_check') then
    alter table public.profiles add constraint profiles_nom_check check (char_length(nom) <= 60);
  end if;
end $$;
grant update (nom) on public.profiles to authenticated;

alter table public.profiles add column if not exists email text; -- (migration 10, au cas où)

-- ---------------------------------------------------------------------
-- 2. Inscription : même fonction que la migration 10, plus le nom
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

  insert into public.profiles (id, prenom, nom, niveau, interets, ville, account_type, email)
  values (
    new.id,
    left(coalesce(meta->>'prenom', ''), 40),
    left(trim(coalesce(meta->>'nom', '')), 60),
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

-- ---------------------------------------------------------------------
-- 3. Liste des membres (e-mail masqué)
-- ---------------------------------------------------------------------
-- « anne.dupont3@gmail.com » → « a.......3@gmail.com »
-- (toujours 7 points, pour ne pas révéler la longueur de l'adresse)
create or replace function public.mask_email(e text) returns text
language sql immutable as $$
  select case
    when e is null or position('@' in e) = 0 then ''
    else left(split_part(e, '@', 1), 1) || '.......'
      || case when char_length(split_part(e, '@', 1)) > 1 then right(split_part(e, '@', 1), 1) else '' end
      || '@' || substr(e, position('@' in e) + 1)
  end;
$$;

drop function if exists public.admin_list_members();
create or replace function public.admin_list_members()
returns table (id uuid, prenom text, nom text, email_masque text, is_admin boolean,
               account_type text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Réservé aux administratrices'; end if;
  return query
    select p.id, p.prenom, p.nom, public.mask_email(u.email::text), p.is_admin,
           p.account_type, p.created_at
    from public.profiles p
    join auth.users u on u.id = p.id
    order by p.is_admin desc, lower(p.prenom), lower(p.nom), p.created_at;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Donner / retirer le statut admin
-- ---------------------------------------------------------------------
create or replace function public.admin_set_admin(p_user uuid, p_value boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Réservé aux administratrices'; end if;
  if p_user = auth.uid() and not p_value then
    raise exception 'Vous ne pouvez pas vous retirer vous-même le statut admin';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'Membre introuvable';
  end if;
  update public.profiles set is_admin = p_value, updated_at = now() where id = p_user;
  if not exists (select 1 from public.profiles where is_admin) then
    raise exception 'Il doit rester au moins une administratrice';
  end if;
end;
$$;

revoke execute on function public.admin_list_members()           from public, anon;
revoke execute on function public.admin_set_admin(uuid, boolean) from public, anon;
grant  execute on function public.admin_list_members()           to authenticated;
grant  execute on function public.admin_set_admin(uuid, boolean) to authenticated;
