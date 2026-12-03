const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {createBackend,hash,ADMIN_PASS}=require('./backend.cjs');
const fs=require('node:fs'),path=require('node:path');

async function runDatabaseTests(){
  const backend=await createBackend(),{db,rpc}=backend;
  const tokenA=crypto.randomUUID(),tokenB=crypto.randomUUID();
  const player=(team,pos,name,extra={})=>rpc('save_centenario_player',{
    source_team:team,source_pos:pos,target_team:team,target_pos:pos,player_name:name,player_photo:null,captain:false,...extra
  },tokenA);
  try{
    await player(0,0,"D'Angelo",{captain:true});
    let original=(await db.query('select * from players where team=0 and pos=0')).rows[0];
    assert.equal(original.owner,hash(tokenA));assert.ok(original.player_id);
    await db.exec(backend.migration);
    assert.deepEqual((await db.query('select * from players where team=0 and pos=0')).rows[0],original,'Migration preserves players and owners');
    await player(0,0,'Ivo nuevo',{player_photo:'https://example.com/foto.jpg'});
    assert.equal((await db.query('select * from players where team=0 and pos=0')).rows[0].player_id,original.player_id,'Rename preserves ID');
    await assert.rejects(()=>rpc('save_centenario_player',{source_team:0,source_pos:0,target_team:0,target_pos:0,player_name:'Ajeno',player_photo:null,captain:false},tokenB),/otro acceso/);
    await player(0,0,'Ivo nuevo',{target_team:1,target_pos:9,captain:true});
    assert.equal((await db.query('select name from players where team=0 and pos=0')).rows[0].name,'','Move releases source');
    assert.equal((await db.query('select player_id from players where team=1 and pos=9')).rows[0].player_id,original.player_id);
    await player(1,1,'Otro capitán',{captain:true});
    assert.equal((await db.query('select count(*)::int as n from players where team=1 and is_captain')).rows[0].n,1);
    await player(0,11,'Suplente');await player(2,0,'Árbitro');
    await player(0,16,'El Profe');
    assert.equal((await db.query('select name from players where team=0 and pos=16')).rows[0].name,'El Profe','Coach slot exists');
    await assert.rejects(()=>player(0,16,'El Profe',{target_team:0,target_pos:5}),/técnico/);
    // Banco de 7: las posiciones 17 y 18 existen y se puede pasar de ahí a la cancha.
    // Estado de producción con el triangular (Equipo 3 = team 3): supabase_dos_equipos.sql lo saca.
    const dosEquipos=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','supabase_dos_equipos.sql'),'utf8');
    await db.exec(`alter table players drop constraint players_team_check;alter table players add constraint players_team_check check (team in (0,1,2,3));
      insert into players(team,pos) select 3,p from generate_series(0,18) p on conflict do nothing;
      alter table chat_messages drop constraint if exists chat_messages_team_check;alter table chat_messages add constraint chat_messages_team_check check (team in (0,1,2,3));
      begin;select set_config('request.headers','{"x-owner":"token-del-equipo-tres"}',true);insert into chat_messages(author,team,text) values ('Del 3',3,'hola');commit;
      update players set name='Anotado en el 3' where team=3 and pos=4`);
    await assert.rejects(()=>db.exec(dosEquipos),/Equipo 3/,'Does not delete anyone registered in team 3');
    await db.exec("rollback");
    assert.equal((await db.query('select count(*)::int as n from players where team=3')).rows[0].n,19,'Nothing deleted when it refuses');
    await db.query("update players set name='' where team=3");
    const betsBefore=(await db.query('select count(*)::int as n from bets')).rows[0].n;
    await db.exec(dosEquipos);await db.exec(dosEquipos);
    assert.equal((await db.query('select count(*)::int as n from players where team=3')).rows[0].n,0,'Team 3 removed');
    assert.equal((await db.query("select count(*)::int as n from chat_messages where author='Del 3' and team is null")).rows[0].n,1,'Team 3 comments kept');
    assert.equal((await db.query('select count(*)::int as n from bets')).rows[0].n,betsBefore,'Bets kept');
    await assert.rejects(()=>db.query('insert into players(team,pos) values (3,0)'),/players_team_check/);
    assert.equal((await db.query("select count(*)::int as n from players where team in (0,1) and pos between 11 and 18 and pos<>16")).rows[0].n,14,'Seven subs per team');
    await player(1,18,'Séptimo');
    await player(1,18,'Séptimo',{target_team:1,target_pos:10});
    assert.equal((await db.query('select name from players where team=1 and pos=10')).rows[0].name,'Séptimo','Sub 7 moves to the pitch');
    assert.equal((await db.query('select name from players where team=1 and pos=18')).rows[0].name,'','Sub 7 slot released');
    await assert.rejects(()=>backend.asOwner(tokenB,d=>d.query("update players set name='intruso' where team=2 and pos=0")),/permission denied/);
    // Simular lugares antiguos sin propietario: el primer guardado los reclama.
    await db.query("update players set name='Sin acceso',owner=null where team=0 and pos=3");
    await player(0,3,'Recuperado');
    assert.equal((await db.query('select owner from players where team=0 and pos=3')).rows[0].owner,hash(tokenA));
    const betId=crypto.randomUUID();
    const bet={bet_id:betId,user_label:'Ivo',prediction:JSON.stringify({s0:3,s1:1,mvp:'Ivo nuevo',refs:{mvp:original.player_id}}),goals:'mas',scorer_name:'',yellow_name:'',chips:500};
    await rpc('save_centenario_bet',bet,tokenA);
    await rpc('save_centenario_bet',{...bet,prediction:JSON.stringify({s0:0,s1:0}),chips:250},tokenA);
    assert.equal((await db.query('select count(*)::int as n from bets')).rows[0].n,1,'Replacement persists exactly once');
    await assert.rejects(()=>rpc('save_centenario_bet',{...bet,chips:7},tokenA),/fichas/);
    assert.equal((await db.query('select amount from bets')).rows[0].amount,250,'Failed replacement preserves previous bet');
    await assert.rejects(()=>rpc('save_centenario_bet',bet,tokenB),/otro acceso/);
    const otherBet=crypto.randomUUID();
    await rpc('save_centenario_bet',{...bet,bet_id:otherBet},tokenB);
    assert.equal((await db.query('select count(*)::int as n from bets')).rows[0].n,2,'Same name can belong to two separate accesses');
    assert.equal((await backend.asOwner(tokenB,d=>d.query('delete from bets where id=$1 returning *',[betId]))).rows.length,0,'RLS protects another bet');
    assert.equal((await backend.asOwner(tokenA,d=>d.query('delete from bets where id=$1 returning *',[betId]))).rows.length,1);
    await assert.rejects(()=>backend.asOwner(tokenA,d=>d.query("insert into chat_messages(id,author,text,image,owner) values(gen_random_uuid(),'Ivo','foto','javascript:alert(1)',$1)",[hash(tokenA)])),/chat_messages_image_check/);
    await backend.asOwner(tokenA,d=>d.query("insert into chat_messages(id,author,text,image,owner) values(gen_random_uuid(),'Ivo','📷','https://example.com/f.jpg',$1)",[hash(tokenA)]));
    await db.exec("delete from chat_messages");
    const chatId=crypto.randomUUID();
    await backend.asOwner(tokenA,d=>d.query('insert into chat_messages(id,author,text,owner) values($1,$2,$3,$4)',[chatId,'Ivo','Llegamos a las 16:45',hash(tokenB)]));
    assert.equal((await db.query('select owner from chat_messages where id=$1',[chatId])).rows[0].owner,hash(tokenA),'Chat stamps real owner');
    assert.equal((await backend.asOwner(tokenB,d=>d.query('delete from chat_messages where id=$1 returning *',[chatId]))).rows.length,0);
    // Comentarios solo para el plantel: tokenA tiene lugares en los equipos; tokenB todavía no.
    const comentarios=fs.readFileSync(path.join(__dirname,'..','supabase_comentarios_equipo.sql'),'utf8');
    await db.exec(comentarios);await db.exec(comentarios);
    const readChat=token=>backend.asOwner(token,d=>d.query('select * from chat_messages')).then(r=>r.rows.length);
    assert.equal(await readChat(tokenA),1,'Squad member reads comments');
    assert.equal(await readChat(tokenB),0,'Public cannot read comments');
    assert.equal((await rpc('admin_list_chat_messages',{admin_pass:ADMIN_PASS},tokenB)).length,1,'Admin reads comments without a slot');
    await assert.rejects(()=>rpc('admin_list_chat_messages',{admin_pass:'incorrecta'},tokenB),/Contraseña de administrador incorrecta/);
    await assert.rejects(()=>rpc('admin_list_chat_messages',{admin_pass:null},tokenB),/Contraseña de administrador incorrecta/);
    assert.equal(await readChat(''),0,'Invalid token reads nothing, without error');
    await assert.rejects(()=>backend.asOwner(tokenB,d=>d.query("insert into chat_messages(author,text) values('Colado','hola')")),/row-level security/,'Public cannot comment');
    const tokenRef=crypto.randomUUID();
    await db.query("update players set name='Árbitro',owner=$1 where team=2 and pos=0",[hash(tokenRef)]);
    assert.equal(await readChat(tokenRef),0,'Referee is not part of a team');
    const tokenDT=crypto.randomUUID();
    await rpc('save_centenario_player',{source_team:1,source_pos:16,target_team:1,target_pos:16,player_name:'DT B',player_photo:null,captain:false},tokenDT);
    assert.equal(await readChat(tokenDT),1,'Coach reads comments');
    await backend.asOwner(tokenDT,d=>d.query("insert into chat_messages(author,text) values('DT B','vamos')"));
    await db.exec(backend.migration);
    assert.equal(await readChat(tokenB),0,'Re-running the repair keeps comments private');
    assert.equal((await rpc('admin_list_chat_messages',{admin_pass:ADMIN_PASS},tokenB)).length,2,'Repair keeps the admin read');
    await db.query("delete from chat_messages where author='DT B'");
    await assert.rejects(()=>rpc('admin_delete_chat_message',{msg_id:chatId,admin_pass:'incorrecta'},tokenB),/Contraseña de administrador incorrecta/);
    await rpc('admin_delete_chat_message',{msg_id:chatId,admin_pass:ADMIN_PASS},tokenB);
    assert.equal((await db.query('select count(*)::int as n from chat_messages where id=$1',[chatId])).rows[0].n,0,'Admin deleted chat message');
    // Clave de admin: solo su hash, en un esquema que el público no puede leer.
    assert.equal(await rpc('centenario_es_admin',{admin_pass:ADMIN_PASS},tokenB),true,'Stored admin key is accepted');
    for(const bad of ['incorrecta','',null])assert.equal(await rpc('centenario_es_admin',{admin_pass:bad},tokenB),false,`Rejects admin key ${JSON.stringify(bad)}`);
    await assert.rejects(()=>backend.asOwner(tokenB,d=>d.query('select * from centenario_privado.admin')),/permission denied/,'Public cannot read the admin hash');
    const clave=fs.readFileSync(path.join(__dirname,'..','supabase_clave_admin.sql'),'utf8');
    await db.exec(clave);await db.exec(clave);
    assert.equal(await rpc('centenario_es_admin',{admin_pass:ADMIN_PASS},tokenB),true,'Re-running the key script keeps the stored key');
    const storedKey=(await db.query('select pass_hash from centenario_privado.admin')).rows[0].pass_hash;
    await db.query('delete from centenario_privado.admin');
    await assert.rejects(()=>rpc('admin_delete_chat_message',{msg_id:crypto.randomUUID(),admin_pass:ADMIN_PASS},tokenB),/Contraseña de administrador incorrecta/,'Without a stored key nobody is admin');
    await db.query('insert into centenario_privado.admin(id,pass_hash) values(1,$1)',[storedKey]);
    await assert.rejects(()=>rpc('save_centenario_bet',bet,''),/Acceso inválido/);

    // El admin puede renombrar y mover un jugador ajeno sin ser su dueño.
    await rpc('save_centenario_player',{
      source_team:1,source_pos:2,target_team:1,target_pos:2,player_name:'Jugador de B',player_photo:null,captain:false
    },tokenB);
    await assert.rejects(()=>rpc('admin_save_centenario_player',{
      admin_pass:'incorrecta',source_team:1,source_pos:2,target_team:1,target_pos:2,player_name:'Hackeado',player_photo:null,captain:false
    },tokenA),/Contraseña de administrador incorrecta/);
    await rpc('admin_save_centenario_player',{
      admin_pass:ADMIN_PASS,source_team:1,source_pos:2,target_team:1,target_pos:2,player_name:'Renombrado por admin',player_photo:null,captain:false
    },tokenA);
    let afterRename=(await db.query('select * from players where team=1 and pos=2')).rows[0];
    assert.equal(afterRename.name,'Renombrado por admin');
    assert.equal(afterRename.owner,hash(tokenB),'Admin rename keeps original owner');
    await rpc('admin_save_centenario_player',{
      admin_pass:ADMIN_PASS,source_team:1,source_pos:2,target_team:1,target_pos:3,player_name:'Movido por admin',player_photo:null,captain:false
    },tokenA);
    assert.equal((await db.query('select name from players where team=1 and pos=2')).rows[0].name,'','Admin move releases source slot');
    const afterMove=(await db.query('select * from players where team=1 and pos=3')).rows[0];
    assert.equal(afterMove.name,'Movido por admin');
    assert.equal(afterMove.owner,hash(tokenB),'Admin move keeps original owner');

    console.log('Database: migrations, ownership, atomic moves, captain, IDs, bets, rollback, private comments, chat and admin edits passed.');
  }finally{await db.close()}
}
module.exports=runDatabaseTests;
if(require.main===module)runDatabaseTests().catch(error=>{console.error(error);process.exitCode=1});
