import {NextResponse} from 'next/server'
import {requireAdmin,AuthError} from '@/lib/auth/session'
import {appUrl} from '@/lib/platform/config'
import {prepareUploads,finalizeUpload,abortPendingUpload} from '@/lib/repositories/assets'
import {validateUploadFile,normalizeMime} from '@/lib/upload/validation'
export const runtime='nodejs'
export async function POST(request:Request){
 try{
  await requireAdmin()
  if(request.headers.get('origin')&&request.headers.get('origin')!==appUrl())return NextResponse.json({error:'Invalid origin'},{status:403})
  const input=await request.json()
  if(input.operation==='prepare'){
   if(!Array.isArray(input.files)||!input.files.length||input.files.length>100)throw new Error('Provide between one and 100 files')
   const files=input.files.map((file:any)=>{if(typeof file.name!=='string'||file.name.length>255||!Number.isSafeInteger(file.size)||file.size<=0||typeof file.type!=='string')throw new Error('Invalid file');const mime=normalizeMime(file.name,file.type),valid=validateUploadFile({name:file.name,type:mime,size:file.size});if(!valid.ok)throw new Error(valid.error);return {originalFilename:file.name,fileSize:file.size,mimeType:mime}})
   const prepared=await prepareUploads(input.eventId??null,files);return NextResponse.json({prepared:prepared.map(p=>({assetId:p.asset.id,url:p.signedUploadUrl}))})
  }
  if(typeof input.assetId!=='string'||!/^[a-f0-9-]{36}$/i.test(input.assetId))throw new Error('Invalid asset')
  if(input.operation==='complete')return NextResponse.json({asset:await finalizeUpload(input.assetId,true)})
  if(input.operation==='abort'){await abortPendingUpload(input.assetId);return NextResponse.json({ok:true})}
  throw new Error('Unknown upload operation')
 }catch(error){return NextResponse.json({error:error instanceof AuthError?error.message:'Upload request failed'},{status:error instanceof AuthError?error.status:400})}
}
