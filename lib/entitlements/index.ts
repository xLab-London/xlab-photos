export interface WorkspaceLimits {
  maxWorkspaces: number
  maxMembers: number | null
  maxStorageBytes: number | null
}

export interface EntitlementProvider {
  getLimits(workspaceId: string): Promise<WorkspaceLimits>
}

/** Self-hosted defaults. One workspace; members and storage are not metered. */
export const communityEntitlements: EntitlementProvider = {
  async getLimits(): Promise<WorkspaceLimits> {
    return {
      maxWorkspaces: 1,
      maxMembers: null,
      maxStorageBytes: null,
    }
  },
}

export async function assertMemberCapacity(
  provider: EntitlementProvider,
  workspaceId: string,
  currentMembers: number,
): Promise<void> {
  const limits = await provider.getLimits(workspaceId)
  if (limits.maxWorkspaces !== 1) {
    throw new Error("self-hosted edition allows exactly one workspace")
  }
  if (limits.maxMembers != null && currentMembers >= limits.maxMembers) {
    throw new Error("Workspace member limit reached")
  }
}
