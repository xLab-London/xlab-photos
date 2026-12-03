export function PendingAccess({
  workspaceMissing,
}: {
  workspaceMissing?: boolean;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-md space-y-2 text-center">
        <h1 className="text-lg font-semibold">
          {workspaceMissing ? "Workspace is not ready" : "Waiting for access"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {workspaceMissing
            ? "Your account does not have access to an archive yet. Contact the person who invited you."
            : "An owner or admin needs to invite you into this workspace before you can open the archive."}
        </p>
      </div>
    </div>
  );
}
