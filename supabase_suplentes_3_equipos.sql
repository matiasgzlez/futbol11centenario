-- Centenario: vuelven los suplentes (7 por equipo) en los 3 equipos del triangular,
-- y se reponen los 7 suplentes que borró supabase_tres_equipos.sql.
-- Ejecutar una vez en el SQL Editor de Supabase. Se puede volver a ejecutar:
-- solo completa lugares vacíos, no pisa a nadie que ya esté anotado.
-- Posiciones: 0-10 titulares, 11-15 y 17-18 suplentes, 16 DT. Equipos 0, 1 y 3 (el 2 es el árbitro).

begin;

alter table public.players drop constraint if exists players_pos_check;
alter table public.players add constraint players_pos_check
  check (pos between 0 and 18 and (team <> 2 or pos = 0));

insert into public.players (team, pos)
select t, p from (values (0),(1),(3)) tt(t)
cross join (values (11),(12),(13),(14),(15),(17),(18)) pp(p)
on conflict do nothing;

-- gasti vuelve como capitán del Equipo 1 solo si nadie más tomó la cinta.
-- gasti: acceso de sus comentarios en el chat; la foto no se pudo identificar
update public.players set name='gasti', photo=null, owner='e88c43b7ad593199e5058dd4764ec06ce6f763f56ad60aaac35e150c6dd00d39', is_captain=true,
  player_id=gen_random_uuid(), updated_at=now()
where team=0 and pos=11 and name='';
-- Martín M M: no tenía foto; sin acceso conocido: lo reclama quien lo guarde primero
update public.players set name='Martín M M', photo=null, owner=null, is_captain=false,
  player_id=gen_random_uuid(), updated_at=now()
where team=0 and pos=12 and name='';
-- Nicolás Tagliafico: no tenía foto; sin acceso conocido: lo reclama quien lo guarde primero
update public.players set name='Nicolás Tagliafico', photo=null, owner=null, is_captain=false,
  player_id=gen_random_uuid(), updated_at=now()
where team=0 and pos=13 and name='';
-- Emilicake: foto y acceso recuperados
update public.players set name='Emilicake', photo='https://xeukyzwstqbaciugubtf.supabase.co/storage/v1/object/public/fotos/ff37c478568e043127f10549bbab22867c92c31c64d56c28d24a2b72ff2b55ec/4f23499a-b459-4c1f-a066-53b16a71a7a0.jpg', owner='ff37c478568e043127f10549bbab22867c92c31c64d56c28d24a2b72ff2b55ec', is_captain=false,
  player_id=gen_random_uuid(), updated_at=now()
where team=1 and pos=11 and name='';
-- Yamil: foto y acceso recuperados
update public.players set name='Yamil', photo='https://xeukyzwstqbaciugubtf.supabase.co/storage/v1/object/public/fotos/30a1747c01614a04c8be9a3950e7318562acfc39fbbf6158c5c3adf9e3d7e573/bffbbd9e-0781-4c4b-bc09-3b64e4598cdd.jpg', owner='30a1747c01614a04c8be9a3950e7318562acfc39fbbf6158c5c3adf9e3d7e573', is_captain=false,
  player_id=gen_random_uuid(), updated_at=now()
where team=1 and pos=12 and name='';
-- Matta: foto y acceso recuperados
update public.players set name='Matta', photo='https://xeukyzwstqbaciugubtf.supabase.co/storage/v1/object/public/fotos/57399a2ded9330dfb7223e54023d6b225a2fed33b2e331fc8dd551a48ea4cc55/b6d97a43-3697-49fb-8bee-fd9f4a5cfffd.jpg', owner='57399a2ded9330dfb7223e54023d6b225a2fed33b2e331fc8dd551a48ea4cc55', is_captain=false,
  player_id=gen_random_uuid(), updated_at=now()
where team=1 and pos=13 and name='';
-- Pablito Nazario: foto y acceso recuperados
update public.players set name='Pablito Nazario', photo='https://xeukyzwstqbaciugubtf.supabase.co/storage/v1/object/public/fotos/752ed8171845f9a241d2cd72cb18c2a07bf72d7924dbf85db53e0d01b32f60c7/a66fefb7-dfc0-4221-902b-2f5cc0a84c70.jpg', owner='752ed8171845f9a241d2cd72cb18c2a07bf72d7924dbf85db53e0d01b32f60c7', is_captain=false,
  player_id=gen_random_uuid(), updated_at=now()
where team=1 and pos=14 and name='';
update public.players set is_captain=false
where team=0 and pos=11 and exists(select 1 from public.players where team=0 and is_captain and pos<>11);

commit;

-- Comprobación: 19 lugares por equipo (11 + 7 suplentes + DT) y los 7 de vuelta en el banco.
select team, count(*) as lugares from public.players group by team order by team;
select team, pos, name, photo is not null as con_foto, owner is not null as con_acceso, is_captain
from public.players where team in (0,1) and pos between 11 and 18 and pos <> 16 and name <> '' order by team, pos;
