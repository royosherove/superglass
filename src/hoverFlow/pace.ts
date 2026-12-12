/** How long one beat of the dots lasts, in milliseconds. */
export const BEAT_MS = 900

/** How far the beat has gone at `now`, counted from `since`: a share from 0 up to 1 that begins anew with every beat. */
export const phaseAt = (now: number, since: number): number => ((now - since) % BEAT_MS) / BEAT_MS
