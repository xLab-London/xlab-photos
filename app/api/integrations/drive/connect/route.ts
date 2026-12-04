import { randomBytes, createHash } from "node:crypto";
import { cookies } from "next/headers";
import { requireAdmin, AuthError } from "@/lib/auth/session";
import { driveOAuth, DRIVE_SCOPE } from "@/lib/integrations/drive";
import { appUrl } from "@/lib/platform/config";
import { assertDriveEnabled } from "@/lib/integrations/drive-config";
export async function POST(request: Request) {
  try {
    if (request.headers.get("origin") !== new URL(appUrl()).origin)
      return Response.json({ error: "Invalid origin" }, { status: 403 });
    const ctx = await requireAdmin();
    assertDriveEnabled(ctx.workspaceId);
    const state = randomBytes(32).toString("base64url"),
      verifier = randomBytes(48).toString("base64url");
    const jar = await cookies();
    jar.set(
      "xlab-drive-state",
      Buffer.from(
        JSON.stringify({
          state,
          verifier,
          user: ctx.profile.id,
          workspace: ctx.workspaceId,
        }),
      ).toString("base64url"),
      {
        httpOnly: true,
        secure: appUrl().startsWith("https:"),
        sameSite: "lax",
        path: "/api/integrations/drive",
        maxAge: 600,
      },
    );
    const url = driveOAuth().generateAuthUrl({
      scope: [DRIVE_SCOPE],
      access_type: "offline",
      prompt: "consent",
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256" as any,
    });
    return Response.json({ url });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof AuthError
            ? e.message
            : "Drive connection is unavailable",
      },
      { status: e instanceof AuthError ? e.status : 503 },
    );
  }
}
