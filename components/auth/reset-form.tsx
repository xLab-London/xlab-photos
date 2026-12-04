"use client";
import { useT } from "@/components/use-t";
import { useState } from "react";
import { createAuthClient } from "better-auth/react";
import { useLocale } from "@/components/locale-provider";
import { localizedPath } from "@/lib/locale";
import { LanguageSelector } from "@/components/language-selector";
const auth = createAuthClient();
export function ResetForm({ token, invalidLink = false }: { token?: string; invalidLink?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      className="mx-auto my-20 flex max-w-sm flex-col gap-4 p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const f = new FormData(e.currentTarget);
        try {
          const result = token
            ? await auth.resetPassword({
                newPassword: String(f.get("password")),
                token,
              })
            : await auth.requestPasswordReset({
                email: String(f.get("email")),
                redirectTo: localizedPath("/reset-password", locale),
              });
          setMessage(
            result.error ? t(token ? "This password link is invalid or expired. Request a new link." : "The request could not be completed. Try again later.") :
              (token
                ? t("Password saved. You can sign in.")
                : t("If your account exists, a password link will be sent.")),
          );
          if (token && !result.error) setSaved(true);
        } catch {
          setMessage(t("The request could not be completed. Try again later."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h1 className="text-xl font-semibold">xLab Photos</h1>
      <LanguageSelector />
      {invalidLink && <p role="alert">{t("This password link is invalid or expired. Request a new link.")}</p>}
      {!saved && <>
      <label>
        {t(token ? "New password" : "Email")}
        <input
          className="mt-2 w-full rounded border p-2"
          name={token ? "password" : "email"}
          type={token ? "password" : "email"}
          minLength={token ? 12 : undefined}
          autoComplete={token ? "new-password" : "email"}
          required
        />
      </label>
      <button
        disabled={busy}
        className="rounded bg-primary p-2 text-primary-foreground"
      >
        {t(token ? "Save password" : "Send password link")}
      </button>
      </>}
      <p role="status">{message}</p>
      <a className={saved ? "rounded bg-primary p-2 text-center text-primary-foreground" : "underline"} href={localizedPath("/login", locale)}>{t(saved ? "Continue to sign in" : "Back to sign in")}</a>
    </form>
  );
}
