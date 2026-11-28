export function PendingAccess({ workspaceMissing }: { workspaceMissing?: boolean }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-md space-y-2 text-center">
        <h1 className="text-lg font-semibold">
          {workspaceMissing ? "Workspace is not ready" : "Waiting for access"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {workspaceMissing
            ? "Apply the database migrations, then sign in again. This installation supports exactly one workspace."
            : "An owner or admin needs to invite you into this workspace before you can open the archive."}
        </p>
      </div>
    </div>
  )
}
