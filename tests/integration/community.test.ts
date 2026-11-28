import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import pg from 'pg'
import {DatabaseClient} from '../../lib/db/query'
import {getPool} from '../../lib/db/pool'
if(!process.env.TEST_DATABASE_URL)throw new Error('An isolated TEST_DATABASE_URL is required')
const admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL})
after(async()=>{await admin.end();await getPool().end()})
test('Community users have identical access, no storage product quota and one archive',async()=>{
 assert.equal((await admin.query('select edition from private.installation')).rows[0].edition,'community')
 const ws=randomUUID(),first=randomUUID(),second=randomUUID()
 await admin.query("insert into workspaces(id,name,slug) values($1,'Community','community')",[ws])
 for(const uid of [first,second])await admin.query('select private.provision_identity($1,$2,$3,$4)',[uid,`${uid}@example.test`,'Fixture',null])
 await admin.query("insert into workspace_memberships(workspace_id,user_id,role) values($1,$2,'owner'),($1,$3,'member')",[ws,first,second])
 await admin.query('insert into workspace_limits(workspace_id,max_members,max_storage_bytes) values($1,1,1)',[ws])
 const one=new DatabaseClient({userId:first,workspaceId:ws}),two=new DatabaseClient({userId:second,workspaceId:ws})
 const item=await one.from('assets').insert({storage_path:`${ws}/fixture.jpg`,original_filename:'fixture.jpg',display_filename:'fixture.jpg',mime_type:'image/jpeg',file_extension:'jpg',file_size:100,sequence_number:1}).select().single();assert.ifError(item.error)
 assert.equal((await two.from('assets').select()).data.length,1)
 assert.ifError((await two.from('assets').update({display_filename:'equal-rights.jpg'}).eq('id',item.data.id)).error)
 assert.equal((await one.from('assets').select().single()).data.display_filename,'equal-rights.jpg')
 assert.ifError((await two.from('events').insert({company:'Optional',event_name:'Equal users'})).error)
 await assert.rejects(admin.query("insert into workspaces(name,slug) values('Second','second')"),/Community has one archive/)
 assert.equal((await getPool().query("select nullif(current_setting('app.user_id',true),'') as uid")).rows[0].uid,null)
})
