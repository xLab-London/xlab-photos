import pg from 'pg'
import {randomUUID} from 'node:crypto'
import {hash} from 'bcryptjs'
const email=process.argv[2]?.trim().toLowerCase()
const password=process.env.USER_PASSWORD
if(!email?.includes('@')||!password||password.length<12)throw new Error('Usage: USER_PASSWORD=<private value> pnpm users:create email; minimum 12 characters')
if(!process.env.ADMIN_DATABASE_URL)throw new Error('ADMIN_DATABASE_URL is required')
const pool=new pg.Pool({connectionString:process.env.ADMIN_DATABASE_URL,max:1})
try{const c=await pool.connect();try{await c.query('BEGIN');const edition=(await c.query('select edition from private.installation')).rows[0].edition
 let workspaces=(await c.query('select id from public.workspaces order by created_at')).rows
 if(edition==='cloud'&&workspaces.length>1&&!process.env.WORKSPACE_ID)throw new Error('Cloud requires explicit WORKSPACE_ID when multiple tenants exist')
 if(!workspaces.length)workspaces=(await c.query("insert into public.workspaces(name,slug,plan) values('xLab Photos','default',$1) returning id",[edition==='cloud'?'internal':'community'])).rows
 const workspaceId=process.env.WORKSPACE_ID??workspaces[0].id
 const uid=randomUUID();await c.query('select private.provision_identity($1,$2,$3,$4)',[uid,email,email.split('@')[0],await hash(password,12)])
 const count=Number((await c.query('select count(*) from public.workspace_memberships where workspace_id=$1',[workspaceId])).rows[0].count)
 await c.query('insert into public.workspace_memberships(workspace_id,user_id,role) values($1,$2,$3)',[workspaceId,uid,count===0?'owner':'member'])
 await c.query('insert into public.workspace_limits(workspace_id) values($1) on conflict do nothing',[workspaceId])
 await c.query('COMMIT');console.log('Account created; credentials were not logged')
}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}finally{await pool.end()}
