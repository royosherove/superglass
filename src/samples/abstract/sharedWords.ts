import type { Explained, Points } from '../explain'

/**
 * The words that the examples drawn with the pack "Abstract bindings" share: the explanations of the shapes that
 * stand in more than one of them, of the two kinds of line, and what is said of a product.
 *
 * A slot names no product, so its explanation says what the slot is and why the factory needs it, and then
 * three questions to ask of whatever fills it. Of a product is said that it is one, its kind of stack and the slot
 * that it fills.
 */

/** What a slot says: a paragraph, then its questions, each beside the need of the app's definition map that it asks about. */
export interface SlotSays {
  about: string
  asks: readonly (readonly [need: string, question: string])[]
}

/** The explanation of a slot: its paragraph, then its questions as one list. */
export function slotWords(key: string, { about, asks }: SlotSays): Explained {
  const questions: Points = { title: 'Questions for a product', points: asks.map(([, question]) => question) }
  return { shapes: [key], says: [about, questions] }
}

export const SPEC_GATE_SAYS =
  'It stops a build from starting on a spec that nobody accepted. In this factory a person decides every time: they see the scope and the checks, and their answer is kept. A wrong spec is cheap to stop here and costly to stop after Build.'

export const SANDBOX_SAYS: SlotSays = {
  about:
    "A throwaway machine for one run. The agent's commands, and the code it just wrote, run here and nowhere else. Without it a wrong command or a bad package reaches the team's own machines.",
  asks: [
    ['isolation', 'How strong is the wall: a container, or a small virtual machine?'],
    ['network-policy', 'What may it reach on the network?'],
    ['max-duration', 'How long may one run last?'],
  ],
}

export const AGENT_SAYS: SlotSays = {
  about:
    'The worker of the Build station: it reads the code, edits files, runs commands and hands back a change. The other slots of that station give it what it works with or limit what it may do.',
  asks: [
    ['task-trigger', 'How is it given a task: by an issue, a chat or a command?'],
    ['model-choice', "Which models can it use: one maker's, or any?"],
    ['permission-model', 'What keeps it from doing what it should not?'],
  ],
}

export const MODEL_SAYS: SlotSays = {
  about:
    'The model itself, behind an address: text goes in and text comes out. The coding agent thinks with it, so how fast it answers and what it costs show in every task.',
  asks: [
    ['api-compat', 'Which request format does it speak?'],
    ['data-residency', 'Where is the data processed?'],
    ['unit-cost', 'What does a million tokens cost?'],
  ],
}

/** The one explanation of every line from a shape to a slot that it needs. */
export function needsWords(links: readonly string[]): Explained {
  return { links, as: 'needs', says: ['The shape at the start cannot do its work without the slot at the end.'] }
}

/** The one explanation of every line from a slot to a product. */
export function bindingWords(links: readonly string[]): Explained {
  return { links, as: 'binding', says: ['This product fills this slot. When it is swapped for another, the slot stays as it is.'] }
}

/** The kinds of stack that a product is of. */
export type ProductClass = 'specialist' | 'developer-platform' | 'hyperscaler' | 'open-source' | 'local'

/** What a product of each kind is, as the words that follow "A product: ". */
export const CLASS_SAYS: Record<ProductClass, string> = {
  specialist: 'a single-purpose service',
  'developer-platform': 'a service of a developer platform',
  hyperscaler: 'a service of one of the large clouds',
  'open-source': 'open source that a team can host itself',
  local: 'a tool that runs on a laptop or on one machine',
}

/** The explanation of a product's plate: that it is a product, its kind of stack, then the slot that it fills, by the slot's label. Nothing else is said of a product. */
export function plateWords(key: string, productClass: ProductClass, slotLabel: string): Explained {
  return { shapes: [key], says: [`A product: ${CLASS_SAYS[productClass]}. Here it fills the slot “${slotLabel}”.`] }
}
