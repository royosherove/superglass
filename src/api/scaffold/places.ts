import { conceptById, runsLike } from '../../model/defaults'
import type { ConceptGroup } from '../../model/defaults'
import type { NodeItem } from '../../model/types'

/**
 * THE LAYOUT OF A STARTER, one table (docs/scaffold.md, "What the folder holds"): from a concept's group to the
 * place a shape of it gets. An agent and a harness get a folder each, wherever they stand; in the main diagram
 * the things one builds get a file each, and people, channels, triggers and plain steps share a page a group.
 */

export interface Place {
  /** A folder a shape (`<at>/<name>/README.md`), a file a shape (`<at>/<name>.md`), or one page for the group (`<at>`). */
  form: 'folder' | 'file' | 'page'
  at: string
  /** The page's title, or what the folder's files are, in the README's table. */
  title: string
  /** What a person writes on every page of the group, whatever the drawing says. */
  asks?: string
}

const STEPS: Place = { form: 'page', at: 'steps.md', title: 'Steps' }
const COMMAND = 'the command or the file that runs this. The drawing holds no command.'

/** In the order the starter lists its files: the folders of agents and harnesses, a file a shape, then the pages the groups share. */
export const PLACES: Readonly<Record<ConceptGroup, Place>> = {
  Agents: { form: 'folder', at: 'agents', title: 'An agent' },
  Harnesses: { form: 'folder', at: 'harnesses', title: 'A harness' },
  Decisions: { form: 'file', at: 'gates', title: 'A gate', asks: 'the rule: what passes.' },
  Context: { form: 'file', at: 'context', title: 'A store of context' },
  Extensions: { form: 'file', at: 'extensions', title: 'An extension' },
  Tools: { form: 'file', at: 'tools', title: 'A tool' },
  Models: { form: 'file', at: 'models', title: 'A model' },
  'Work and code': { form: 'file', at: 'work', title: 'Work and code' },
  'CI/CD': { form: 'file', at: 'delivery', title: 'A pipeline', asks: COMMAND },
  Tests: { form: 'file', at: 'tests', title: 'Tests', asks: COMMAND },
  Environments: { form: 'file', at: 'environments', title: 'An environment' },
  'Access and safety': { form: 'file', at: 'access', title: 'Access and safety' },
  People: { form: 'page', at: 'people.md', title: 'People' },
  Channels: { form: 'page', at: 'channels.md', title: 'Channels' },
  Triggers: { form: 'page', at: 'triggers.md', title: 'Triggers' },
  'Agent processes': STEPS,
  Workflows: STEPS,
  Flow: STEPS,
  Architecture: STEPS,
}

/** Where a place stands in that order. */
export const placeRank = (place: Place): number => Object.values(PLACES).indexOf(place)

/** The group a shape is of: its concept's, and for a service of AWS the group of the concept it runs like. None: a shape with no concept. */
export function groupOf(node: NodeItem): ConceptGroup | undefined {
  const concept = conceptById(node.concept)
  return concept && (conceptById(runsLike(concept.id)) ?? concept).group
}

/** The place a shape gets in the main diagram. A shape with no concept is a step. */
export function placeOf(node: NodeItem): Place {
  const group = groupOf(node)
  return group === undefined ? STEPS : PLACES[group]
}
