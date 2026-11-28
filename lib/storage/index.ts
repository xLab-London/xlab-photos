import 'server-only'
import {storageProvider} from './provider'
import {buildOriginalPath,buildThumbnailPath,STORAGE_BUCKET} from './paths'
import type {StorageStatus} from './status'
export {buildOriginalPath,buildThumbnailPath,buildDerivativePath,STORAGE_BUCKET} from './paths'
export type {StorageStatus} from './status'
export interface UploadOriginalInput {assetId:string;eventId?:string|null;workspaceId?:string|null;extension:string;contentType:string;body:ArrayBuffer|Blob|Buffer}
export interface UploadOriginalResult {storage_bucket:string;storage_path:string}
export async function uploadOriginal(input:UploadOriginalInput):Promise<UploadOriginalResult>{const key=buildOriginalPath(input.assetId,input.extension,input.workspaceId);const body=Buffer.isBuffer(input.body)?input.body:input.body instanceof Blob?Buffer.from(await input.body.arrayBuffer()):Buffer.from(input.body as ArrayBuffer);await storageProvider().write(key,body,input.contentType);return {storage_bucket:STORAGE_BUCKET,storage_path:key}}
export async function getSignedAssetUrl(key:string,expires=600,options?:{download?:string|boolean;transform?:unknown}){return storageProvider().signedRead(key,expires,options?.download)}
export async function getThumbnailUrl(assetId:string,storagePath:string,mimeType:string,fallback:string|null=null){
 const ws=storagePath.split('/')[0];const scoped=/^[0-9a-f-]{36}$/.test(ws)?ws:undefined
 const thumbnail=buildThumbnailPath(assetId,scoped)
 if(await storageProvider().head(thumbnail))return storageProvider().signedRead(thumbnail)
 if(mimeType.startsWith('video/'))return fallback
 return storageProvider().signedRead(storagePath)
}
export async function downloadOriginal(key:string){return new Blob([new Uint8Array(await storageProvider().read(key))])}
export async function deleteStorageObject(key:string){await storageProvider().remove(key)}
export async function storageObjectExists(key:string){return Boolean(await storageProvider().head(key))}
export function getStorageStatus():StorageStatus{return {provider:process.env.STORAGE_PROVIDER==='s3'?'S3 compatible':'Local filesystem',configured:true,bucket:STORAGE_BUCKET}}
