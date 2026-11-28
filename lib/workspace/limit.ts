/** Pure guard shared by the database trigger and application checks. */
export function assertSingleWorkspace(existingCount: number): void {
  if (existingCount >= 1) {
    throw new Error("self-hosted edition allows exactly one workspace")
  }
}

export function canCreateWorkspace(existingCount: number): boolean {
  return existingCount < 1
}
