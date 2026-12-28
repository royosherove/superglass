import { cfnTypes } from '../../model/cfn'
import { CONCEPTS, SHIPPED_PACKS } from '../../model/defaults'
import type { ConceptGroup } from '../../model/defaults'
import { MAKER_SETS } from '../../model/makerSets'
import { makerSetOf } from '../../model/productShapes'
import { JUDGED, MADE_FROM, NOT_KNOWN, NOT_KNOWN_WORDS } from './facts'
import { CLOUDFORMATION, CLOUDFORMATION_PLAIN } from './forms/cloudformation'
import { TERRAFORM, TERRAFORM_PLAIN } from './forms/terraform'
import { WORKFLOW } from './forms/workflow'
import { idLines } from './idLines'
import type { NamedPack } from './idLines'
import { NO_GUIDE_YET } from './tail'

/**
 * THE GUIDE an agent is handed with a file, before the tail: what a true drawing of a company's file is, said
 * once and shortly. IT IS THE SAME FOR EVERY FILE: the app never decides what kind a file is (the agent says
 * that in its one sentence), so every built form's paragraph is there and the agent takes the one it named.
 */

/** The groups of the catalogue a pipeline's things are found in. Their ids are handed with the guide, so that no id is guessed: an id the catalogue does not have refuses the whole batch. */
export const GUIDE_GROUPS: readonly ConceptGroup[] = ['Triggers', 'Work and code', 'CI/CD', 'Tests', 'Environments']

/** The most the agent writes into the note's three braces together. */
export const BRACES_MOST = 600

/** Each built form's paragraph, the first built first. */
export const FORMS: ReadonlyArray<readonly string[]> = [WORKFLOW, CLOUDFORMATION, TERRAFORM]

/** The same forms for a copy of the app that holds no resource type of AWS: every resource is a plain shape there. */
const PLAIN_FORMS: ReadonlyArray<readonly string[]> = [WORKFLOW, CLOUDFORMATION_PLAIN, TERRAFORM_PLAIN]

/** The most characters of one form's paragraph, and the bound that the whole guide stays under. */
export const PARAGRAPH_MOST = 2400
export const GUIDE_UNDER = 13_000

/** The packs of the cloud makers that came with the app, in the order of their table, each with the name that its own file says: read at the call, never typed. */
const makerPacks = (): NamedPack[] => MAKER_SETS.flatMap(([pack]) => SHIPPED_PACKS.filter((taken) => taken.id === pack).map((taken): NamedPack => [pack, taken.name]))

/** The guide's lines. None begins as an operation does: the operations under it are the tail's alone. */
export function guide(): string[] {
  return [
    'They stand under THE GUIDE, which says how the ops before them are made:',
    '- Layers: a new drawing has one layer, "Layer 1", the lowest. Give it the name of your lowest layer with { "op": "updateLayer", "layer": "Layer 1", "name": … } and add the others above it, lowest first, with { "op": "addLayer", "name": … }. Give every shape its "layer".',
    `- A shape is { "op": "addShape", "concept": …, "label": …, "layer": …, "factory": { "facts": { "${MADE_FROM}": …, "${NOT_KNOWN}": … } } }: every shape holds those two facts. A connector names its ends by their labels: { "op": "connect", "from": …, "to": … }.`,
    `- "${MADE_FROM}" is the file's name and the place in it ("deploy.yml, job build"; "deploy.yml, line 4"), and ends "${JUDGED}" where the concept was your judgement and not a fixed word of the file's form.`,
    `- "${NOT_KNOWN}" is what a factory needs and the file does not say of that shape, joined by commas, in these words: ${NOT_KNOWN_WORDS.join('; ')}; add a plain phrase of your own where none fits. Each fact stays under 200 characters.`,
    `- Set no other field of "factory" on a shape or a connector: no time, cost, rate, count of people or load, unless the file states the figure and "${MADE_FROM}" names its line.`,
    '- Copy no value of a secret, a key or an address into a label.',
    '- Take every "concept" from this list by its id; where nothing fits, draw a plain shape with "kind": "roundedBox" and no concept:',
    ...idLines(GUIDE_GROUPS, CONCEPTS, makerPacks(), (shape) => makerSetOf(shape)?.pack),
    ...(cfnTypes().length > 0 ? FORMS : PLAIN_FORMS).flat(),
    `If it is another kind of file: the points before the first "If it is" alone apply, and "Left out" begins "${NO_GUIDE_YET}".`,
    `THE TAIL. End your ops with these, to the letter but for the words in braces. Fill the note's three braces with at most ${BRACES_MOST} characters together: your one sentence, then "Left out" and "Could not tell", written there ONCE and nowhere else.`,
  ]
}
