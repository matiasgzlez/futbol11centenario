-- Centenario: los comentarios (la tribuna) quedan solo para quien tiene un lugar de jugador,
-- suplente o DT en el Equipo 1 o el Equipo 2. Ejecutar una vez en el SQL Editor de Supabase.
-- Se puede volver a ejecutar. No toca jugadores, boletas ni comentarios.
--
-- El resto sigue público: ver equipos, ver boletas y apostar en el Prode.
-- La identidad es la misma de siempre: el token del navegador que viaja en el header x-owner
-- y que la base compara (hasheado) con players.owner.
begin;

-- true si el acceso de esta petición cargó algún lugar de los equipos 0 o 1 (no cuenta el árbitro).
-- No lanza error con un token inválido: en una política de lectura eso rompería toda la consulta.
create or replace function public.centenario_es_del_plantel() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare token text := coalesce(current_setting('request.headers',true)::json->>'x-owner','');
begin
  if char_length(token) < 16 or char_length(token) > 200 then return false; end if;
  return exists (
    select 1 from public.players p
    where p.team in (0,1) and p.name <> ''
      and p.owner = encode(sha256(convert_to(token,'UTF8')),'hex')
  );
end $$;
revoke all on function public.centenario_es_del_plantel() from public;
grant execute on function public.centenario_es_del_plantel() to anon;

-- "(select ...)" hace que Postgres evalúe la función una vez por consulta y no por fila.
drop policy if exists "chat leer" on public.chat_messages;
create policy "chat leer" on public.chat_messages for select to anon
  using ((select public.centenario_es_del_plantel()));
drop policy if exists "chat insertar" on public.chat_messages;
create policy "chat insertar" on public.chat_messages for insert to anon
  with check (owner = public.centenario_owner() and (select public.centenario_es_del_plantel()));

notify pgrst, 'reload schema';
commit;
