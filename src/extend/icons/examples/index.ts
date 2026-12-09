import { examplesIn } from '../../examples'

/**
 * The examples the kind `icons` ships: every `*.superglass-ext.json` of this folder (Blueprint, Blueprint grammar,
 * Blueprint pictures). Loaded when an example is asked for (the kind's row names this file by a loader,
 * ../kind.ts), never with the first download.
 */
export function iconExamples(): Promise<{ name: string; extension: unknown }[]> {
  return examplesIn(import.meta.glob('./*.superglass-ext.json', { import: 'default' }) as Record<string, () => Promise<unknown>>)
}
