import {randomBytes} from 'node:crypto'
import {writeFile} from 'node:fs/promises'
const secret=()=>randomBytes(32).toString('hex')
const passwords={postgres:secret(),xlab_app:secret(),xlab_auth:secret(),xlab_queue:secret()}
const values:Record<string,string>={APP_BASE_URL:'http://localhost:3000',POSTGRES_PASSWORD:passwords.postgres,ADMIN_DATABASE_URL:`postgresql://postgres:${passwords.postgres}@db:5432/xlab_photos`,DATABASE_URL:`postgresql://xlab_app:${passwords.xlab_app}@db:5432/xlab_photos`,AUTH_DATABASE_URL:`postgresql://xlab_auth:${passwords.xlab_auth}@db:5432/xlab_photos`,QUEUE_DATABASE_URL:`postgresql://xlab_queue:${passwords.xlab_queue}@db:5432/xlab_photos`,BETTER_AUTH_SECRET:secret(),STORAGE_SIGNING_SECRET:secret(),STORAGE_PROVIDER:'local',MEDIA_ROOT:'/app/data/media'}
await writeFile('.env',Object.entries(values).map(([k,v])=>`${k}=${v}`).join('\n')+'\n',{mode:0o600,flag:'wx'})
console.log('Created private .env with independent random credentials; existing configuration is never overwritten')
