import { LoginForm } from "@/components/auth/login-form"
import { safeNextPath } from "@/lib/security/redirect"
import { requestLocale } from "@/lib/locale-server"
import { translate } from "@/lib/i18n"

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>
}) {
  const params = await searchParams
  const nextPath = safeNextPath(params.next)
  const locale = await requestLocale()

  return (
    <>
      {params.error === "auth_callback" && (
        <div className="fixed inset-x-0 top-0 z-50 bg-destructive px-4 py-2 text-center text-sm text-destructive-foreground">
          {translate(locale,"Invitation link is invalid or expired. Ask an administrator to resend it.")}
        </div>
      )}
      <LoginForm nextPath={nextPath} />
    </>
  )
}
