-- Centenario Awards (edición 2026): votación después del partido.
-- Ejecutar en el SQL Editor del proyecto Supabase. Se puede volver a ejecutar: no borra votos.
-- supabase_reparacion.sql ya incluye este mismo bloque.
--
-- Solo vota el plantel (jugadores y DT anotados en un equipo), un voto por categoría, hasta el
-- domingo 6/12 a las 23 hs (ver centenario_awards_cierre).
-- Cada voto es definitivo; las categorías que faltan se pueden votar en cualquier momento.
-- Los votos son anónimos: la tabla no se puede leer desde la API. Si se pudiera, el hash del
-- dueño coincidiría con players.owner y se sabría quién votó a quién como "pecho frío".
-- La web solo recibe los totales y los votos propios, por centenario_award_state().
-- Necesita centenario_es_del_plantel(), de supabase_comentarios_equipo.sql (o de la reparación).
begin;
do $$ begin
  if to_regprocedure('public.centenario_es_del_plantel()') is null then
    raise exception 'Primero ejecutá supabase_comentarios_equipo.sql: los Awards los vota solo el plantel.';
  end if;
end $$;

create table if not exists public.award_votes (
  owner text not null,
  category text not null check (category ~ '^[a-z]{2,24}$'),
  player_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (owner, category)
);
alter table public.award_votes enable row level security;
revoke all on public.award_votes from anon, authenticated;

-- Cierre de la votación: domingo 6/12 a las 23 hs de Argentina. Para estirarla, cambiar esta
-- fecha y volver a ejecutar el archivo: la web toma la hora de cierre de acá.
create or replace function public.centenario_awards_cierre() returns timestamptz
language sql immutable set search_path = '' as $$ select timestamptz '2026-12-06 23:00:00-03' $$;

-- Totales por categoría y jugador, cantidad de votantes, los votos de quien consulta y el cierre.
-- Con un acceso inválido devuelve los totales y "mine" vacío, sin error.
create or replace function public.centenario_award_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  token text := coalesce(current_setting('request.headers',true)::json->>'x-owner','');
  h text := case when char_length(token) between 16 and 200 then encode(sha256(convert_to(token,'UTF8')),'hex') end;
begin
  return jsonb_build_object(
    -- Votaron: accesos que siguen anotados en el Equipo 1 o el 2 (así nunca supera a los habilitados).
    'voters', (select count(distinct a.owner) from public.award_votes a
      where exists (select 1 from public.players p where p.owner = a.owner and p.team in (0,1) and p.name <> '')),
    'tally', coalesce((
      select jsonb_object_agg(t.category, t.players) from (
        select c.category, jsonb_object_agg(c.player_id::text, c.votes) as players from (
          select a.category, a.player_id, count(*)::int as votes from public.award_votes a group by 1, 2
        ) c group by c.category
      ) t
    ), '{}'::jsonb),
    'mine', coalesce((select jsonb_object_agg(a.category, a.player_id::text) from public.award_votes a where a.owner = h), '{}'::jsonb),
    'closes_at', public.centenario_awards_cierre()
  );
end $$;

-- Vota en una categoría. Cada voto es definitivo, pero las categorías que faltan se pueden
-- votar en cualquier momento. Solo vota el plantel (titulares, suplentes y DT del Equipo 1 o 2)
-- y solo se puede votar a quien está anotado: titulares y suplentes en casi todas las categorías,
-- los DT solo en "tecnico" y el árbitro solo en "arbitro". Se vota por el identificador estable.
create or replace function public.save_centenario_vote(award text, player text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h text := public.centenario_owner(); pid uuid;
begin
  if now() >= public.centenario_awards_cierre() then raise exception 'Las votaciones ya cerraron.'; end if;
  if not public.centenario_es_del_plantel() then
    raise exception 'Solo votan los jugadores y DT anotados en un equipo.';
  end if;
  if award is null or award !~ '^[a-z]{2,24}$' then raise exception 'Categoría inválida.'; end if;
  select p.player_id into pid from public.players p
    where p.name <> '' and p.player_id is not null and p.player_id::text = player
      and case when award = 'arbitro' then p.team = 2
               else p.team in (0,1) and (p.pos = 16) = (award = 'tecnico') end;
  if pid is null then raise exception 'Ese jugador ya no está en el plantel. Actualizá y volvé a votar.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('awards:' || h, 0));
  if (select count(*) from public.award_votes a where a.owner = h) >= 40 then raise exception 'Demasiadas categorías.'; end if;
  insert into public.award_votes(owner, category, player_id) values (h, award, pid) on conflict do nothing;
  if not found then raise exception 'Ya votaste en esta categoría. El voto no se puede cambiar.'; end if;
  return public.centenario_award_state();
end $$;

revoke all on function public.centenario_awards_cierre() from public;
revoke all on function public.centenario_award_state() from public;
revoke all on function public.save_centenario_vote(text, text) from public;
grant execute on function public.centenario_award_state() to anon;
grant execute on function public.save_centenario_vote(text, text) to anon;

notify pgrst, 'reload schema';
commit;
