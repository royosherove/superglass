import { examplesIn } from '../../examples'

/**
 * The examples the kind "rule" ships: every `*.superglass-ext.json` of this folder (Gate before production). Loaded
 * when an example is asked for (the kind's row names this file by a loader, ../kind.ts), never with the first
 * download.
 */
export function ruleExamples(): Promise<{ name: string; extension: unknown }[]> {
  return examplesIn(import.meta.glob('./*.superglass-ext.json', { import: 'default' }) as Record<string, () => Promise<unknown>>)
}
