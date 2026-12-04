"use client";

import { useT } from "@/components/use-t";
import { useState, type FormEvent } from "react";
import { createAuthClient } from "better-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Images } from "lucide-react";
import { safeNextPath } from "@/lib/security/redirect";
import { useLocale } from "@/components/locale-provider";
import { localizedPath } from "@/lib/locale";
import { LanguageSelector } from "@/components/language-selector";

export function LoginForm({ nextPath = "/" }: { nextPath?: string }) {
  const t = useT();
  const locale = useLocale();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const auth = createAuthClient();
      const { error: signInError } = await auth.signIn.email({
        email,
        password,
      });
      if (signInError) {
        setError(t("Sign-in failed. Check your email and password."));
        return;
      }
      window.location.href = safeNextPath(nextPath);
    } catch {
      setError(t("The request could not be completed. Try again later."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-8">
        <LanguageSelector />
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Images className="size-6" />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              xLab Photos
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("Sign in to your photo archive.")}
            </p>
          </div>
        </div>

        <form
          onSubmit={onSubmit}
          className="space-y-4 rounded-lg border border-border bg-card p-6 shadow-sm"
        >
          <div className="space-y-2">
            <Label htmlFor="email">{t("Email")}</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">{t("Password")}</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading}>
            {t(loading ? "Signing in…" : "Sign in")}
          </Button>
        </form>

        <p className="text-center text-xs text-muted-foreground">
          <a href={localizedPath("/reset-password", locale)} className="underline">
            {t("Forgot your password?")}
          </a>
        </p>
      </div>
    </div>
  );
}
