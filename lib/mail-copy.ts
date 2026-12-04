import { translate } from "@/lib/i18n";
import type { Locale } from "@/lib/locale";
export function passwordMail(locale: Locale, url: string) {
  return {
    subject: `xLab Photos — ${translate(locale, "set your password")}`,
    text: `${translate(locale, "Choose a password for your xLab Photos account:")} ${url}\n\n${translate(locale, "If you did not request this email, you can ignore it.")}`,
  };
}
export function invitationMail(locale: Locale, url: string) {
  return {
    subject: `xLab Photos — ${translate(locale, "workspace invitation")}`,
    text: `${translate(locale, "You have been added to a workspace. Sign in with your existing account:")} ${url}`,
  };
}
