-- Centenario: banco de 7 suplentes por equipo (antes 5).
-- Ejecutar una vez en el SQL Editor de Supabase. Se puede volver a ejecutar.
-- No toca a nadie anotado: solo agrega dos lugares vacíos por equipo.
-- Posiciones: 11 a 15 y 17 a 18 son suplentes; la 16 sigue siendo el DT.
begin;

alter table public.players drop constraint if exists players_pos_check;
alter table public.players add constraint players_pos_check
  check (pos between 0 and 18 and (team <> 2 or pos = 0));

insert into public.players (team, pos)
select t, p from generate_series(0,1) t cross join (values (17),(18)) v(p)
on conflict do nothing;

commit;

-- Comprobación: tiene que dar 7 y 7.
select team, count(*) as suplentes
from public.players
where team in (0,1) and pos between 11 and 18 and pos <> 16
group by team order by team;
