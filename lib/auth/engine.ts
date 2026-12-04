import { betterAuth } from "better-auth"
import { nextCookies } from "better-auth/next-js"
import { compare, hash } from "bcryptjs"
import pg from "pg"
import { appUrl } from "@/lib/platform/config"
import { sendMail } from "@/lib/platform/mail"
import { passwordEmailLocale } from "@/lib/locale"
import { passwordMail } from "@/lib/mail-copy"

type AuthEngine = ReturnType<typeof createEngine>
let engine: AuthEngine | undefined
export function getAuth() {
  if (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32) throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters")
  if (!process.env.AUTH_DATABASE_URL) throw new Error("AUTH_DATABASE_URL is required")
  return engine ??= createEngine()
}
function createEngine() {
  return betterAuth({
    appName: "xLab Photos", baseURL: appUrl(), secret: process.env.BETTER_AUTH_SECRET,
    database: new pg.Pool({ connectionString: process.env.AUTH_DATABASE_URL, max: 5 }),
    user: { modelName: "auth_user" }, session: { modelName: "auth_session", expiresIn: 60*60*24*7 },
    account: { modelName: "auth_account" }, verification: { modelName: "auth_verification" },
    advanced: { database: { generateId: "uuid" }, useSecureCookies: appUrl().startsWith("https:") },
    emailAndPassword: {
      enabled: true, disableSignUp: true,
      password: { hash: password => hash(password, 12), verify: ({hash: stored, password}) => compare(password, stored) },
      sendResetPassword: async ({user,url},request) => {
        const locale = passwordEmailLocale(url, request?.headers)
        const message = passwordMail(locale,url)
        await sendMail(user.email,message.subject,message.text,locale)
      },
    },
    plugins: [nextCookies()],
  })
}
