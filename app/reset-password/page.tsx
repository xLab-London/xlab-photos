import { ResetForm } from '@/components/auth/reset-form'
export default async function ResetPage({searchParams}:{searchParams:Promise<{token?:string;error?:string}>}){const params=await searchParams;return <ResetForm token={typeof params.token==='string'?params.token:undefined} invalidLink={Boolean(params.error)}/>}
