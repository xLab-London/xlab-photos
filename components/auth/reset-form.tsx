"use client"
import { useState } from 'react'
import { createAuthClient } from 'better-auth/react'
const auth=createAuthClient()
export function ResetForm({token}:{token?:string}){
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 return <form className="mx-auto my-20 flex max-w-sm flex-col gap-4 p-6" onSubmit={async e=>{e.preventDefault();setBusy(true);const f=new FormData(e.currentTarget);try{const result=token?await auth.resetPassword({newPassword:String(f.get('password')),token}):await auth.requestPasswordReset({email:String(f.get('email')),redirectTo:'/reset-password'});setMessage(result.error?.message??(token?'Parolanız kaydedildi. Giriş yapabilirsiniz.':'Hesabınız varsa parola bağlantısı gönderilecektir.'))}catch{setMessage('İşlem tamamlanamadı. Daha sonra tekrar deneyin.')}finally{setBusy(false)}}}>
 <h1 className="text-xl font-semibold">xLab Photos</h1><label>{token?'Yeni parola':'E-posta'}<input className="mt-2 w-full rounded border p-2" name={token?'password':'email'} type={token?'password':'email'} minLength={token?12:undefined} autoComplete={token?'new-password':'email'} required /></label><button disabled={busy} className="rounded bg-primary p-2 text-primary-foreground">{token?'Parolayı kaydet':'Parola bağlantısı gönder'}</button><p role="status">{message}</p><a href="/login">Girişe dön</a></form>
}
