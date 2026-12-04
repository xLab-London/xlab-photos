"use client"
import { useT } from "@/components/use-t"
import { AlertTriangle } from "lucide-react"

export function ConfigurationErrorView({ message }: { message: string }) {
  const t = useT()
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="max-w-lg rounded-lg border border-border bg-card p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
          <AlertTriangle className="size-6" />
        </div>
        <h1 className="text-lg font-semibold tracking-tight">{t("Archive configuration required")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        <p className="mt-4 text-left text-xs leading-relaxed text-muted-foreground">
          {t("Set the server environment variables:")}
          <br />
          <code className="rounded bg-muted px-1 py-0.5">DATABASE_URL</code>
          <br />
          <code className="rounded bg-muted px-1 py-0.5">AUTH_DATABASE_URL</code>
        </p>
        <p className="mt-4 text-xs text-muted-foreground">
          {t("See the setup guide, then try again after configuration.")}{" "}<a href="https://github.com/xLab-London/xlab-photos#readme" className="underline">README</a>
        </p>
      </div>
    </div>
  )
}
