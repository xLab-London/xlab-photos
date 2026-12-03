"use client";

import { createContext, useContext, type ReactNode } from "react";
import type {
  AppRole,
  CollectionAccessLevel,
  Profile,
  WorkspaceRole,
} from "@/lib/auth/types";

interface AuthContextValue {
  workspaceRole?: WorkspaceRole | null;
  profile: Profile;
  edition: "community" | "cloud";
  grants: Record<string, CollectionAccessLevel>;
  isAdmin: boolean;
  canDownloadCollection: (collectionId: string) => boolean;
  canViewCollection: (collectionId: string) => boolean;
  /** True if the user may download this asset (admin or download grant on any of its collections). */
  canDownloadAsset: (collectionIds: string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  profile,
  workspaceRole,
  grants,
  edition,
  children,
}: {
  workspaceRole?: WorkspaceRole | null;
  profile: Profile;
  edition: "community" | "cloud";
  grants: Record<string, CollectionAccessLevel>;
  children: ReactNode;
}) {
  const isAdmin = profile.role === "admin";
  const value: AuthContextValue = {
    profile,
    workspaceRole,
    edition,
    grants,
    isAdmin,
    canViewCollection: (collectionId) =>
      isAdmin || Boolean(grants[collectionId]),
    canDownloadCollection: (collectionId) =>
      isAdmin || grants[collectionId] === "download",
    canDownloadAsset: (collectionIds) =>
      isAdmin || collectionIds.some((id) => grants[id] === "download"),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function useIsAdmin(): boolean {
  return useAuth().isAdmin;
}

export type { AppRole };
