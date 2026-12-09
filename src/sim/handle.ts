import { TECH } from '../name.mjs'

/**
 * The page's handle for a person's script: one property of the window, on which the app lays what a script may
 * reach. It is named by the technical word of the declaration: said with the word that the declaration writes,
 * and laid under every word that it reads, so that a script of an earlier word finds the same object. No other
 * module asks the declaration for the handle's name.
 */

/** The name of the page's handle for a person's script, as the app says it. */
export const HANDLE = TECH.pageHandle.written

/**
 * Lays `parts` on the page's handle: ONE object under every name that is read. What the host holds under any of
 * those names already stays on it, an earlier word's first and today's over it, and `parts` over both.
 */
export function layHandle(host: Record<string, unknown>, parts: Record<string, unknown>): void {
  const names = TECH.pageHandle.read
  const handle: Record<string, unknown> = Object.assign({}, ...[...names].reverse().map((name) => host[name]), parts)
  for (const name of names) host[name] = handle
}
