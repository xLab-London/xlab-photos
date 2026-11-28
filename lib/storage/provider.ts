import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto'
import {mkdir,stat,readFile,writeFile,unlink,rename} from 'node:fs/promises'
import path from 'node:path'
import {S3Client,GetObjectCommand,PutObjectCommand,HeadObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3'
import {getSignedUrl} from '@aws-sdk/s3-request-presigner'
import {appUrl} from '@/lib/platform/config'
export interface StorageHead {size:number; contentType:string}
export interface StorageProvider {
 signedRead(key:string,expires?:number,download?:string|boolean):Promise<string>
 signedWrite(key:string,size:number,contentType:string):Promise<string>
 head(key:string):Promise<StorageHead|null>
 read(key:string):Promise<Buffer>
 write(key:string,body:Buffer,contentType:string):Promise<void>
 remove(key:string):Promise<void>
}
export function safeStoragePath(key:string){
 if(!key||key.includes('\\')||key.includes('\0')||key.split('/').some(p=>p==='..'||p==='.'||p==='')||path.isAbsolute(key))throw new Error('Invalid storage path')
 const base=path.resolve(/* turbopackIgnore: true */ process.env.MEDIA_ROOT??'./data/media');const target=path.resolve(base,key)
 if(!target.startsWith(base+path.sep))throw new Error('Invalid storage path')
 return target
}
function signingSecret(){const secret=process.env.STORAGE_SIGNING_SECRET??process.env.BETTER_AUTH_SECRET;if(!secret||secret.length<32)throw new Error('Storage signing secret must have at least 32 characters');return secret}
export function signLocal(claims:{key:string;method:'GET'|'PUT';size?:number;contentType?:string;download?:string|boolean},expires=600){
 safeStoragePath(claims.key)
 const payload=Buffer.from(JSON.stringify({...claims,expires:Date.now()+expires*1000})).toString('base64url')
 return `${payload}.${createHmac('sha256',signingSecret()).update(payload).digest('base64url')}`
}
export function verifyLocal(token:string,method:string):{key:string;method:string;size?:number;contentType?:string;download?:string|boolean}{
 const [payload,signature,extra]=token.split('.');if(!payload||!signature||extra)throw new Error('Invalid storage token')
 const expected=createHmac('sha256',signingSecret()).update(payload).digest();const supplied=Buffer.from(signature,'base64url')
 if(expected.length!==supplied.length||!timingSafeEqual(expected,supplied))throw new Error('Invalid storage token')
 const value=JSON.parse(Buffer.from(payload,'base64url').toString());if(value.method!==method||!Number.isFinite(value.expires)||value.expires<Date.now())throw new Error('Expired storage token')
 safeStoragePath(value.key);return value
}
class LocalStorage implements StorageProvider {
 async signedRead(key:string,expires=600,download?:string|boolean){return `${appUrl()}/api/storage/local?token=${signLocal({key,method:'GET',download},expires)}`}
 async signedWrite(key:string,size:number,contentType:string){return `${appUrl()}/api/storage/local?token=${signLocal({key,method:'PUT',size,contentType})}`}
 async head(key:string){try{const s=await stat(/* turbopackIgnore: true */ safeStoragePath(key));return s.isFile()?{size:s.size,contentType:'application/octet-stream'}:null}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e}}
 async read(key:string){return readFile(/* turbopackIgnore: true */ safeStoragePath(key))}
 async write(key:string,body:Buffer,_type:string){const target=safeStoragePath(key);await mkdir(path.dirname(target),{recursive:true});const temporary=`${target}.${randomUUID()}.tmp`;await writeFile(temporary,body,{flag:'wx'});await rename(temporary,target)}
 async remove(key:string){await unlink(safeStoragePath(key)).catch(e=>{if(e.code!=='ENOENT')throw e})}
}
class S3Storage implements StorageProvider {
 private client:S3Client;private bucket:string
 constructor(){
  for(const k of ['S3_ENDPOINT','S3_BUCKET','S3_ACCESS_KEY_ID','S3_SECRET_ACCESS_KEY'])if(!process.env[k])throw new Error(`${k} is required`)
  this.bucket=process.env.S3_BUCKET!;this.client=new S3Client({endpoint:process.env.S3_ENDPOINT,region:process.env.S3_REGION??'auto',requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',forcePathStyle:process.env.S3_FORCE_PATH_STYLE!=='false',credentials:{accessKeyId:process.env.S3_ACCESS_KEY_ID!,secretAccessKey:process.env.S3_SECRET_ACCESS_KEY!}})
 }
 async signedRead(key:string,expires=600,download?:string|boolean){safeStoragePath(key);return getSignedUrl(this.client,new GetObjectCommand({Bucket:this.bucket,Key:key,...(download?{ResponseContentDisposition:`attachment; filename*=UTF-8''${encodeURIComponent(typeof download==='string'?download:'download')}`}:{})}),{expiresIn:expires})}
 async signedWrite(key:string,size:number,contentType:string){safeStoragePath(key);return getSignedUrl(this.client,new PutObjectCommand({Bucket:this.bucket,Key:key,ContentType:contentType,ContentLength:size,IfNoneMatch:'*'}),{expiresIn:600})}
 async head(key:string){try{const h=await this.client.send(new HeadObjectCommand({Bucket:this.bucket,Key:key}));return {size:h.ContentLength??0,contentType:h.ContentType??'application/octet-stream'}}catch(e){if((e as any).$metadata?.httpStatusCode===404)return null;throw e}}
 async read(key:string){const r=await this.client.send(new GetObjectCommand({Bucket:this.bucket,Key:key}));if(!r.Body)throw new Error('Object body missing');return Buffer.from(await r.Body.transformToByteArray())}
 async write(key:string,body:Buffer,contentType:string){safeStoragePath(key);await this.client.send(new PutObjectCommand({Bucket:this.bucket,Key:key,Body:body,ContentType:contentType}))}
 async remove(key:string){safeStoragePath(key);await this.client.send(new DeleteObjectCommand({Bucket:this.bucket,Key:key}))}
}
let provider:StorageProvider|undefined
export function storageProvider(){return provider??=(process.env.STORAGE_PROVIDER==='s3'?new S3Storage():new LocalStorage())}
