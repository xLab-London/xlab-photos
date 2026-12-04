import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import {
  driveOAuth,
  storeDriveTokens,
  DRIVE_SCOPE,
} from "@/lib/integrations/drive";
import { appUrl } from "@/lib/platform/config";
import { assertDriveEnabled } from "@/lib/integrations/drive-config";
export async function GET(request: Request) {
  try {
    const ctx = await requireAdmin();
    assertDriveEnabled(ctx.workspaceId);
    const url = new URL(request.url),
      jar = await cookies(),
      raw = jar.get("xlab-drive-state")?.value;
    jar.set("xlab-drive-state", "", {
      path: "/api/integrations/drive",
      maxAge: 0,
      httpOnly: true,
      secure: appUrl().startsWith("https:"),
    });
    const state = JSON.parse(
      raw ? Buffer.from(raw, "base64url").toString("utf8") : "null",
    );
    if (
      !state ||
      state.state !== url.searchParams.get("state") ||
      state.user !== ctx.profile.id ||
      state.workspace !== ctx.workspaceId ||
      !url.searchParams.get("code")
    )
      throw new Error("Invalid OAuth callback");
    const { tokens } = await driveOAuth().getToken({
      code: url.searchParams.get("code")!,
      codeVerifier: state.verifier,
    });
    if (!tokens.refresh_token) throw new Error("Reconnect with offline access");
    if (tokens.scope && !tokens.scope.split(" ").includes(DRIVE_SCOPE))
      throw new Error("Drive permission was not granted");
    await storeDriveTokens(tokens);
    return NextResponse.redirect(appUrl() + "/import?connected=1");
  } catch {
    return NextResponse.redirect(appUrl() + "/import?error=connection");
  }
}
