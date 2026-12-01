-- Centenario: reinicio para una nueva convocatoria.
-- Ejecutar en el SQL Editor de Supabase DESPUÉS de supabase_reparacion.sql.
--
-- Qué hace:
--   * Libera todos los lugares de los tres equipos (titulares, suplentes y DT):
--     sin nombre, sin foto, sin dueño y sin capitán. El árbitro NO se toca. Los lugares siguen existiendo, vacíos,
--     así cualquiera puede volver a anotarse desde la web.
--   * Borra TODAS las boletas del Prode.
--   * NO toca los comentarios (ver el bloque opcional al final).
--
-- Es irreversible: si querés conservar una copia, exportá antes las tablas
-- players y bets desde Table Editor → Export to CSV.

begin;

update public.players
set name = '', photo = null, owner = null, player_id = null,
    is_captain = false, updated_at = now()
where team in (0, 1, 3);

delete from public.bets;

commit;

-- Comprobación: 0 jugadores anotados, 0 boletas y el árbitro intacto.
select
  (select count(*) from public.players where team in (0,1,3) and name <> '') as jugadores_anotados,
  (select name from public.players where team = 2 and pos = 0)           as arbitro,
  (select count(*) from public.bets)                     as boletas;

-- OPCIONAL: borrar también todos los comentarios. Sacá los "--" de la línea
-- de abajo si querés arrancar con la tribuna vacía.
-- delete from public.chat_messages;
