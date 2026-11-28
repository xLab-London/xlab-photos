export type Edition = "community" | "cloud"
export const edition: Edition = "community"
export const isCommunity = edition === "community"
export const appUrl = () => (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "")
export const isDatabaseConfigured = () => Boolean(process.env.DATABASE_URL)
export const isAuthConfigured = () => Boolean(process.env.DATABASE_URL && process.env.AUTH_DATABASE_URL && process.env.BETTER_AUTH_SECRET)
