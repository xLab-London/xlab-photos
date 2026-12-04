import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { DataProvider } from "@/components/data-provider";
import { AppShell } from "@/components/app-shell";
import { ConfigurationErrorView } from "@/components/configuration-error";
import { Toaster } from "@/components/ui/sonner";
import {
  edition,
  isAuthConfigured,
  isDatabaseConfigured,
} from "@/lib/platform/config";
import {
  loadCatalogForUser,
  ConfigurationError,
} from "@/lib/repositories/catalog";
import { DEFAULT_NAMING_RULES } from "@/lib/naming";
import { PendingAccess } from "@/components/auth/pending-access";
import { logError } from "@/lib/log";
import { getAccessContext } from "@/lib/auth/session";
import { AuthProvider } from "@/components/auth/auth-provider";
import { WorkspaceSelector } from "@/components/auth/workspace-selector";
import { LocaleProvider } from "@/components/locale-provider";
import { requestLocale } from "@/lib/locale-server";
import { headers } from "next/headers";
import "./globals.css";

const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "xLab Photos",
  description: "Store and organize your photos and videos in albums.",
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#ffffff",
};

export const dynamic = "force-dynamic";

function ShellHtml({
  children,
  lang = "en",
}: {
  children: React.ReactNode;
  lang?: "en" | "tr";
}) {
  return (
    <html lang={lang} className="bg-background">
      <body
        className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased`}
      >
        <LocaleProvider locale={lang}>{children}</LocaleProvider>
      </body>
    </html>
  );
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const publicLocale = await requestLocale();
  if (!isDatabaseConfigured()) {
    return (
      <ShellHtml lang={publicLocale}>
        <ConfigurationErrorView message="DATABASE_URL is not set." />
      </ShellHtml>
    );
  }

  if (!isAuthConfigured()) {
    return (
      <ShellHtml lang={publicLocale}>
        <ConfigurationErrorView message="DATABASE_URL and BETTER_AUTH_SECRET are required for authentication." />
      </ShellHtml>
    );
  }

  if ((await headers()).get("x-xlab-public-page") === "1") {
    return <ShellHtml lang={publicLocale}>{children}<Toaster position="bottom-right" /></ShellHtml>;
  }
  const access = await getAccessContext();

  // Unauthenticated (login / auth callback) — render children without app shell.
  if (!access) {
    return (
      <ShellHtml lang={publicLocale}>
        {children}
        <Toaster position="bottom-right" />
      </ShellHtml>
    );
  }

  if (!access.workspaceId || !access.workspaceRole) {
    return (
      <ShellHtml>
        <PendingAccess workspaceMissing={!access.workspaceId} />
      </ShellHtml>
    );
  }

  let catalog;
  try {
    catalog = await loadCatalogForUser(access);
  } catch (err) {
    const message =
      err instanceof ConfigurationError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Unable to load catalog from PostgreSQL.";
    logError("catalog", err);
    return (
      <ShellHtml>
        <ConfigurationErrorView message={message} />
      </ShellHtml>
    );
  }

  return (
    <ShellHtml lang={catalog.preferences.locale}>
      <AuthProvider
        workspaceRole={access.workspaceRole}
        edition={edition}
        profile={access.profile}
        grants={Object.fromEntries(access.grants.entries())}
      >
        <DataProvider
          key={access.workspaceId}
          initialCatalog={{
            ...catalog,
            namingRules: catalog.namingRules ?? DEFAULT_NAMING_RULES,
          }}
        >
          <AppShell
            workspaceSelector={
              edition === "cloud" ? <WorkspaceSelector /> : null
            }
          >
            {children}
          </AppShell>
        </DataProvider>
      </AuthProvider>
      <Toaster position="bottom-right" />
    </ShellHtml>
  );
}
