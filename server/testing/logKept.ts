import { vi } from 'vitest'

/**
 * The lines that the server writes to its own log from here on, one for each call of its logger: `console.error`
 * is handed a stand-in that keeps them and prints nothing. A row gives the logger back with `vi.restoreAllMocks()`.
 */
export function logKept(): string[] {
  const lines: string[] = []
  vi.spyOn(console, 'error').mockImplementation((...said: unknown[]) => void lines.push(said.join(' ')))
  return lines
}
