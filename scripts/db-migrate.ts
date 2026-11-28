import pg from 'pg'
import {PgBoss} from 'pg-boss'
import {readFile,readdir} from 'node:fs/promises'
import path from 'node:path'
const admin=process.env.ADMIN_DATABASE_URL
if(!admin)throw new Error('ADMIN_DATABASE_URL is required; this command never falls back to the live source')
if(new URL(admin).hostname.endsWith('.supabase.co'))throw new Error('Refusing to run target migrations on Supabase')
if(process.argv.includes('--cloud'))throw new Error('Cloud requires the private xlab-photos-cloud distribution')
const edition='community'
const pool=new pg.Pool({connectionString:admin,max:1})
const literal=(s:string)=>"'"+s.replaceAll("'","''")+"'"
try{
 const c=await pool.connect()
 try{
  await c.query('select pg_advisory_lock(700329117)')
  await c.query('CREATE TABLE IF NOT EXISTS public.schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
  const applied=new Set((await c.query('SELECT name FROM public.schema_migrations')).rows.map(r=>r.name))
  for(const file of (await readdir(path.resolve('db/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
   if(applied.has(file))continue
   const sql=await readFile(path.resolve('db/migrations',file),'utf8')
   await c.query('BEGIN');try{await c.query(sql);await c.query('INSERT INTO public.schema_migrations(name) VALUES($1)',[file]);await c.query('COMMIT')}catch(e){await c.query('ROLLBACK');throw e}
   console.log(`Applied ${file}`)
  }
  const installed=await c.query('SELECT edition FROM private.installation WHERE id=1')
  const hasUsers=Number((await c.query('SELECT count(*) FROM public.auth_user')).rows[0].count)>0
  if(hasUsers&&installed.rows[0].edition!==edition)throw new Error('Existing installation edition cannot be changed by this command')
  await c.query('UPDATE private.installation SET edition=$1 WHERE id=1',[edition])
  for(const [role,key] of [['xlab_app','DATABASE_URL'],['xlab_auth','AUTH_DATABASE_URL'],['xlab_queue','QUEUE_DATABASE_URL']] as const){
   const value=process.env[key];if(!value)throw new Error(`${key} is required`)
   const u=new URL(value);if(decodeURIComponent(u.username)!==role)throw new Error(`${key} must use ${role}`)
   const password=decodeURIComponent(u.password);if(password.length<16)throw new Error('Database role passwords must have at least 16 characters')
   if(!(await c.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role])).rowCount)await c.query(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD ${literal(password)}`)
  }
  await c.query('GRANT USAGE ON SCHEMA public,private TO xlab_app; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO xlab_app; REVOKE ALL ON auth_user,auth_account,auth_session,auth_verification,schema_migrations FROM xlab_app; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO xlab_app; REVOKE EXECUTE ON FUNCTION private.provision_identity(uuid,text,text,text) FROM xlab_app; GRANT EXECUTE ON FUNCTION public.allocate_event_sequences(uuid,integer) TO xlab_app')
  await c.query('GRANT USAGE ON SCHEMA public,private TO xlab_auth; GRANT SELECT,INSERT,UPDATE,DELETE ON public.auth_user,public.auth_account,public.auth_session,public.auth_verification TO xlab_auth; GRANT EXECUTE ON FUNCTION private.provision_identity(uuid,text,text,text) TO xlab_auth')
  await c.query('CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION xlab_queue; GRANT USAGE ON SCHEMA public TO xlab_queue; GRANT SELECT,UPDATE,DELETE ON public.media_outbox TO xlab_queue; DROP POLICY IF EXISTS media_outbox_dispatch ON public.media_outbox; CREATE POLICY media_outbox_dispatch ON public.media_outbox FOR ALL TO xlab_queue USING(true) WITH CHECK(false)')
  const boss=new PgBoss({connectionString:admin,schema:'pgboss'}); await boss.start(); await boss.stop();
  await c.query('GRANT ALL ON ALL TABLES IN SCHEMA pgboss TO xlab_queue; GRANT ALL ON ALL SEQUENCES IN SCHEMA pgboss TO xlab_queue; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pgboss TO xlab_queue')
  console.log(`Independent ${edition} database is ready`)
 }finally{await c.query('select pg_advisory_unlock(700329117)');c.release()}
}finally{await pool.end()}
