import "server-only"

import { redirect } from "next/navigation"
import { requireAdmin, requireSession } from "@/lib/auth/session"
import { AuthError } from "@/lib/auth/session"

/** Redirect non-admins away from admin-only pages. */
export async function requireAdminPage() {
  try {
    await requireAdmin()
  } catch (err) {
    if (err instanceof AuthError && err.status === 401) {
      redirect("/login")
    }
    redirect("/")
  }
}

export async function requireSessionPage() {
  try {
    return await requireSession()
  } catch {
    redirect("/login")
  }
}
