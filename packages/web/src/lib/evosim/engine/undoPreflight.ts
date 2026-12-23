export type Preflight =
  | { ok: true }
  | { ok: false; flag: "CHANGED" | "OCCUPIED" };

export function preflightUndo(input: { expectedHash: string; actualHash: string | null; pathOccupied: boolean }): Preflight {
  if (input.pathOccupied) return { ok: false, flag: "OCCUPIED" };
  if (input.actualHash === null || input.actualHash !== input.expectedHash) return { ok: false, flag: "CHANGED" };
  return { ok: true };
}
