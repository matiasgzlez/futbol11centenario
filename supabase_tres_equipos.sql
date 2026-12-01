-- Centenario: triangular de 3 equipos de 11, sin suplentes.
-- Ejecutar una vez en el SQL Editor de Supabase, DESPUÉS de supabase_suplentes.sql.
-- Se puede volver a ejecutar.
--
-- Qué hace:
--   * Libera y borra los lugares de suplentes (posiciones 11 a 15, 17 y 18) de los
--     equipos 1 y 2. Quien estaba en el banco se tiene que volver a anotar.
--   * Crea el Equipo 3 (en la base es team = 3, porque team = 2 es el árbitro):
--     11 titulares (posiciones 0 a 10) y DT (posición 16), todos vacíos.
--   * Borra TODAS las boletas del Prode: ahora se pronostican los 3 partidos.
--   * No toca a los titulares ni a los DT de los equipos 1 y 2, ni al árbitro,
--     ni los comentarios.
--
-- Es irreversible: si querés una copia, exportá antes players y bets a CSV.

begin;

delete from public.players where team in (0, 1) and pos not between 0 and 10 and pos <> 16;

alter table public.players drop constraint if exists players_team_check;
alter table public.players add constraint players_team_check check (team in (0, 1, 2, 3));
alter table public.players drop constraint if exists players_pos_check;
alter table public.players add constraint players_pos_check
  check ((pos between 0 and 10 or pos = 16) and (team <> 2 or pos = 0));

insert into public.players (team, pos)
select t, p from (values (0),(1),(3)) tt(t)
cross join (select generate_series(0,10) union all select 16) pp(p)
on conflict do nothing;

-- Los comentarios de jugadores del Equipo 3 llevan team = 3.
alter table public.chat_messages drop constraint if exists chat_messages_team_check;
alter table public.chat_messages add constraint chat_messages_team_check check (team in (0, 1, 2, 3));

delete from public.bets;

commit;

-- Comprobación: 12 lugares por equipo (11 + DT), 1 árbitro y 0 boletas.
select team, count(*) as lugares, count(*) filter (where name <> '') as anotados
from public.players group by team order by team;
select count(*) as boletas from public.bets;
