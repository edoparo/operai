/** A browser-only id for an item that has no server id yet (a file being chosen or uploaded). */
export const newLocalId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `local-${Math.random().toString(36).slice(2)}`
