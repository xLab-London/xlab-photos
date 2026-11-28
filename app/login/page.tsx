import { LoginForm } from "@/components/auth/login-form"
import { safeNextPath } from "@/lib/security/redirect"

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>
}) {
  const params = await searchParams
  const nextPath = safeNextPath(params.next)

  return (
    <>
      {params.error === "auth_callback" && (
        <div className="fixed inset-x-0 top-0 z-50 bg-destructive px-4 py-2 text-center text-sm text-destructive-foreground">
          Invitation link is invalid or expired. Ask an admin to resend the invite.
        </div>
      )}
      <LoginForm nextPath={nextPath} />
    </>
  )
}
