import {spawn} from 'node:child_process'
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {migrationClient} from '@/lib/migration/db'
import {storageProvider} from '@/lib/storage/provider'
import {buildThumbnailPath} from '@/lib/storage/paths'
const db=migrationClient();const r=await db.from('assets').select('id,storage_path,workspace_id').eq('media_type','video').eq('status','ready');if(r.error)throw r.error
for(const asset of r.data??[]){const output=buildThumbnailPath(asset.id,asset.workspace_id);if(await storageProvider().head(output))continue;const dir=await mkdtemp(path.join(tmpdir(),'xlab-thumb-'));try{const input=path.join(dir,'input');const target=path.join(dir,'poster.jpg');await writeFile(input,await storageProvider().read(asset.storage_path));await new Promise<void>((resolve,reject)=>{const child=spawn('ffmpeg',['-i',input,'-frames:v','1','-vf','scale=640:-1',target],{stdio:'ignore'});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(new Error('Video thumbnail failed')))});await storageProvider().write(output,await readFile(target),'image/jpeg')}finally{await rm(dir,{recursive:true,force:true})}}
