import type { ArchDocument } from '../../src/model/types'
import { readUi, turnPrompt } from './context'

/** What the tests of the agent's words share: a first message as a program is handed it, and the tools a text names. */

/** What a first message about a document hands the program, from a tab that says `ui`: nothing was said or changed before it. */
export function firstTurn(document: ArchDocument, ui: unknown, id = 'line'): string {
  return turnPrompt({ id, document, ui: readUi(ui), before: null, previousDiagram: null, editedMeanwhile: false, earlier: [], message: 'hello' })
}

/** Every word of a text that is shaped like a tool's name (lower case, joined by underscores), each once, in the alphabet's order. */
export function toolsNamed(text: string): string[] {
  return [...new Set(text.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [])].sort()
}
