-- Centenario: la clave de admin deja de estar escrita en la web y en los SQL del repo.
-- Supabase guarda solo su hash (sha256) en el esquema centenario_privado, que la API no expone.
-- Ejecutar una vez en el SQL Editor de Supabase. Se puede volver a ejecutar: no toca la clave guardada.
--
-- Después, cargar la clave en una consulta aparte (no guardarla en ningún archivo del repo):
--   insert into centenario_privado.admin (id, pass_hash)
--   values (1, encode(sha256(convert_to('LA_CLAVE_NUEVA','UTF8')),'hex'))
--   on conflict (id) do update set pass_hash = excluded.pass_hash;
-- La misma consulta sirve para cambiarla. Mientras no haya clave cargada, nadie entra como admin.
begin;

create schema if not exists centenario_privado;
revoke all on schema centenario_privado from public, anon, authenticated;
create table if not exists centenario_privado.admin (
  id integer primary key check (id = 1),
  pass_hash text not null
);
alter table centenario_privado.admin enable row level security;
revoke all on centenario_privado.admin from public, anon, authenticated;

-- true si la clave coincide con la guardada; sin clave guardada, siempre false.
-- La web la usa para validar el ingreso al panel; las funciones de admin, en cada acción.
create or replace function public.centenario_es_admin(admin_pass text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(admin_pass, '') <> '' and exists (
    select 1 from centenario_privado.admin a
    where a.id = 1 and a.pass_hash = encode(sha256(convert_to(admin_pass, 'UTF8')), 'hex')
  );
$$;
revoke all on function public.centenario_es_admin(text) from public;
grant execute on function public.centenario_es_admin(text) to anon;

create or replace function public.admin_save_centenario_player(
  admin_pass text, source_team integer, source_pos integer, target_team integer, target_pos integer,
  player_name text, player_photo text, captain boolean default false
) returns setof public.players
language plpgsql security definer set search_path = '' as $$
begin
  if not public.centenario_es_admin(admin_pass) then
    raise exception 'Contraseña de administrador incorrecta';
  end if;
  return query select * from public._apply_centenario_player_change(
    null, true,
    source_team, source_pos, target_team, target_pos,
    player_name, player_photo, captain
  );
end $$;

create or replace function public.admin_delete_chat_message(msg_id uuid, admin_pass text)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.centenario_es_admin(admin_pass) then
    raise exception 'Contraseña de administrador incorrecta';
  end if;
  if msg_id is null then
    delete from public.chat_messages;
  else
    delete from public.chat_messages where id = msg_id;
  end if;
  return true;
end $$;

notify pgrst, 'reload schema';
commit;
