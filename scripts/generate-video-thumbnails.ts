import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {migrationClient} from '@/lib/migration/db'
import {storageProvider} from '@/lib/storage/provider'
import {buildThumbnailPath} from '@/lib/storage/paths'
import {writeVideoPoster} from '@/lib/jobs/video-input'
const db=migrationClient();const r=await db.from('assets').select('id,storage_path,workspace_id').eq('media_type','video').eq('status','ready');if(r.error)throw r.error
for(const asset of r.data??[]){const output=buildThumbnailPath(asset.id,asset.workspace_id);if(await storageProvider().head(output))continue;const dir=await mkdtemp(path.join(tmpdir(),'xlab-thumb-'));try{const input=path.join(dir,'input');const target=path.join(dir,'poster.jpg');await writeFile(input,await storageProvider().read(asset.storage_path));await writeVideoPoster(input,target,640);await storageProvider().write(output,await readFile(target),'image/jpeg')}finally{await rm(dir,{recursive:true,force:true})}}
