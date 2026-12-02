-- Centenario: se saca el Equipo 3 y se vuelve a 2 equipos (Equipo 1 y 2) con 7 suplentes y DT cada uno.
-- Ejecutar una vez en el SQL Editor de Supabase. Se puede volver a ejecutar.
--
-- Qué hace:
--   * Borra los lugares del Equipo 3 (en la base, team = 3). Si alguien se anotó ahí,
--     no borra nada y avisa con un error (para moverlo antes desde el panel admin).
--   * Vuelve a limitar los equipos a 0, 1 y 2 (2 = árbitro) en jugadores y comentarios.
--   * NO toca a los jugadores de los equipos 1 y 2, ni al árbitro, ni las boletas, ni los comentarios.

begin;

do $$
begin
  if exists (select 1 from public.players where team = 3 and name <> '') then
    raise exception 'Hay jugadores anotados en el Equipo 3: movelos antes de correr este SQL.';
  end if;
  if exists (select 1 from public.chat_messages where team = 3) then
    update public.chat_messages set team = null where team = 3;
  end if;
end $$;

delete from public.players where team = 3;

alter table public.players drop constraint if exists players_team_check;
alter table public.players add constraint players_team_check check (team in (0, 1, 2));
alter table public.players drop constraint if exists players_pos_check;
alter table public.players add constraint players_pos_check
  check (pos between 0 and 18 and (team <> 2 or pos = 0));

alter table public.chat_messages drop constraint if exists chat_messages_team_check;
alter table public.chat_messages add constraint chat_messages_team_check check (team in (0, 1, 2));

commit;

-- Comprobación: 19 lugares en cada equipo (11 + 7 suplentes + DT), 1 árbitro y las boletas que había.
select team, count(*) as lugares, count(*) filter (where name <> '') as anotados
from public.players group by team order by team;
select count(*) as boletas from public.bets;
