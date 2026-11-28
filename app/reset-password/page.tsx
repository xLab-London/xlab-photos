import { ResetForm } from '@/components/auth/reset-form'
export default async function ResetPage({searchParams}:{searchParams:Promise<{token?:string}>}){return <ResetForm token={(await searchParams).token}/>}
