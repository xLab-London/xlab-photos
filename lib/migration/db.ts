import {DatabaseClient} from '@/lib/db/query'
export function migrationClient(){
 const userId=process.env.IMPORT_ACTOR_ID,workspaceId=process.env.IMPORT_WORKSPACE_ID
 if(!userId||!workspaceId)throw new Error('Optional Drive import requires explicit IMPORT_ACTOR_ID and IMPORT_WORKSPACE_ID')
 return new DatabaseClient({userId,workspaceId})
}
