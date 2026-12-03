export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/** A successful void action is still success. Never use its payload as a status. */
export async function executeAction<T>(
  action: () => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await action() };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Operation failed",
    };
  }
}
