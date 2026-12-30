import { fontsHeld } from './blockFonts'
import type { BlockFonts } from './blockFonts'
import { BLOCK_BOUND, DIAGRAM_KEY } from './blockForm'
import { optionsSet } from './blockOptions'
import type { BlockOptions } from './blockOptions'

/** What a block holds: the diagram as it was written, and the options that are set. */
export interface BlockRead extends BlockOptions {
  diagram: unknown
  /** The font of the diagram's brand, where the block brings it (./blockFonts.ts). */
  fonts?: BlockFonts
}

/** Why what was handed over is no block: it is longer than a block may be, it is no JSON (or no text at all), or it is JSON that holds no diagram. */
export interface BlockUnread {
  refused: 'too long' | 'no JSON' | 'no diagram'
}

/**
 * The text of a block's attribute, as the browser hands it over, read back: the diagram and the options that
 * are set. What is no text (an element without the attribute hands over null) is refused as no JSON, so
 * nothing that is handed over makes it throw. The length is held against the bound before anything is read.
 * A key that is no option is passed over, and so is an option with a value that it does not take. The diagram
 * is handed on as it was written and is NOT validated here: whoever draws it reads it through the validator
 * first.
 */
export function readBlock(attribute: unknown): BlockRead | BlockUnread {
  if (typeof attribute !== 'string') return { refused: 'no JSON' }
  if (attribute.length > BLOCK_BOUND) return { refused: 'too long' }
  let held: unknown
  try {
    held = JSON.parse(attribute)
  } catch {
    return { refused: 'no JSON' }
  }
  if (typeof held !== 'object' || held === null || Array.isArray(held) || !Object.hasOwn(held, DIAGRAM_KEY)) return { refused: 'no diagram' }
  const fonts = fontsHeld(held)
  return { diagram: (held as Record<string, unknown>)[DIAGRAM_KEY], ...optionsSet(held), ...(fonts && { fonts }) }
}
