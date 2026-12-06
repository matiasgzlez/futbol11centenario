const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {PGlite} = require('@electric-sql/pglite');

const hash = token => crypto.createHash('sha256').update(token).digest('hex');
// Clave de admin solo para la base de prueba: la real se carga en Supabase y no está en el repo.
const ADMIN_PASS = 'clave-de-prueba-admin';
async function createBackend(){
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql as 'select string_to_array(name,''/'')';
    create publication supabase_realtime;
  `);
  // Partir de los archivos existentes detecta incompatibilidades con la versión previa.
  for(const file of ['supabase.sql','supabase_owner.sql','supabase_v2.sql','supabase_nombres.sql','supabase_bloquear_borrado.sql']){
    await db.exec(fs.readFileSync(path.join(__dirname,'..',file),'utf8'));
  }
  const migration=fs.readFileSync(path.join(__dirname,'..','supabase_reparacion.sql'),'utf8');
  await db.exec(migration);
  await db.query("insert into centenario_privado.admin(id,pass_hash) values(1,$1) on conflict(id) do update set pass_hash=excluded.pass_hash",[hash(ADMIN_PASS)]);
  let queue=Promise.resolve();
  const run=(operation)=>{
    const result=queue.then(operation);
    queue=result.catch(()=>{});
    return result;
  };
  const asOwner=(token,operation)=>run(async()=>{
    await db.exec('begin');
    try{
      await db.query("select set_config('request.headers',$1,true)",[JSON.stringify({'x-owner':token})]);
      await db.exec('set local role anon');
      const result=await operation(db);
      await db.exec('commit');return result;
    }catch(error){await db.exec('rollback');throw error}
  });
  const rpc=(name,args,token)=>asOwner(token,async db=>{
    if(name==='admin_delete_chat_message'){
      return (await db.query('select public.admin_delete_chat_message($1,$2) as ok',[args.msg_id||null,args.admin_pass])).rows;
    }
    if(name==='centenario_es_admin'){
      return (await db.query('select public.centenario_es_admin($1) as ok',[args.admin_pass])).rows[0].ok;
    }
    if(name==='admin_list_chat_messages'){
      return (await db.query('select * from public.admin_list_chat_messages($1,$2)',[args.admin_pass,args.max_rows??500])).rows;
    }
    if(name==='centenario_award_state'){
      return (await db.query('select public.centenario_award_state() as s')).rows[0].s;
    }
    if(name==='save_centenario_vote'){
      return (await db.query('select public.save_centenario_vote($1,$2) as s',[args.award??null,args.player??null])).rows[0].s;
    }
    if(name==='admin_save_centenario_player'){
      const params=[args.admin_pass,args.source_team,args.source_pos,args.target_team,args.target_pos,args.player_name,args.player_photo,args.captain];
      return (await db.query(`select * from public.admin_save_centenario_player(${params.map((_,i)=>'$'+(i+1)).join(',')})`,params)).rows;
    }
    const params=name==='save_centenario_player'?
      [args.source_team,args.source_pos,args.target_team,args.target_pos,args.player_name,args.player_photo,args.captain]:
      [args.bet_id,args.user_label,args.prediction,args.goals,args.scorer_name,args.yellow_name,args.chips];
    if(!['save_centenario_player','save_centenario_bet'].includes(name))throw new Error('Unexpected RPC');
    return (await db.query(`select * from public.${name}(${params.map((_,i)=>'$'+(i+1)).join(',')})`,params)).rows;
  });
  return {db,run,asOwner,rpc,migration,hash,failRpc:false,failStorage:false,emptyRpc:false,reads:0};
}
module.exports={createBackend,hash,ADMIN_PASS};
