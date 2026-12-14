/**
 * The checks for changes that are asking a host now, by the address they ask about. A check is begun by a
 * person's press, or by the app behind a kept copy that a person's press opened, and may take as long as the
 * host takes to answer: the press of the check stops it.
 */
const asking = new Map<string, AbortController>()

/** Whether a check of this address is asking now. */
export function isChecking(address: string): boolean {
  return asking.has(address)
}

/** Notes that a check of this address asks from now on: what stops it. */
export function checkBegins(address: string): AbortController {
  const stop = new AbortController()
  asking.set(address, stop)
  return stop
}

/** The check of this address has been answered or stopped. */
export function checkEnds(address: string): void {
  asking.delete(address)
}

/** Stops the check of this address that is asking. */
export function stopChecking(address: string): void {
  asking.get(address)?.abort()
}
