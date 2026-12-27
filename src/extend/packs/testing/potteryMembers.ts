import { EXTENSION_FORMAT } from '../../format'

/**
 * A view and a rule of our own making, as files of the folder "extensions" of a pack hold them: for the rows of
 * whoever reads such a folder. Each is what a person sends: no stamp.
 */

/** A view: what each kiln of a pottery took in a run. */
export const firings = (id = 'x-firings', name = 'Firings'): Record<string, unknown> => ({
  format: EXTENSION_FORMAT,
  version: 1,
  id,
  kind: 'view',
  contract: 1,
  name,
  about: 'What each kiln took in a run.',
  content: { icon: 'coins', plays: 'load', lens: 'cost', card: { say: '{measure.cost} in all.' }, dock: { title: name, blocks: [{ block: 'table', of: 'shapes', columns: ['name', 'cost'] }] } },
})

/** A rule: an agent does not load a kiln with no check before it. */
export const checkedFirst = (id = 'x-checked-first', level = 'warning'): Record<string, unknown> => ({
  format: EXTENSION_FORMAT,
  version: 1,
  id,
  kind: 'rule',
  contract: 1,
  name: 'Checked first',
  about: 'An agent should not load a kiln with no check before it.',
  content: { level, shapes: { does: 'agent' }, reaches: { concept: ['production'] }, without: { concept: 'approval-gate' }, say: '{name} loads {to} with no check before it.' },
})

/** What the kind of a view says of every view, and what the card says of the rule above. */
export const VIEW_SAYS = 'It adds a tab beside Bottleneck. It reads your run and changes nothing in your drawing.'
export const RULE_SAYS = 'It adds a rule to Build\'s list "To fix", under "Worth fixing". It reads your drawing and changes nothing in it.'
export const RULE_ALSO = 'It checks every drawing of the workspace.'
/** The first words of what a card says of a member of a pack: that it is not added, before what it does once it is. */
export const NOT_ADDED_FIRST = 'In this pack, not added. Once you add it:'
/** What a card says of a member where the plan of an install was asked: the first words, then what the workspace keeps under its id. */
export const IN_WORKSPACE_FIRST = 'In this workspace today:'
export const NOTHING_KEPT = 'Nothing is kept under this id.'
export const SAME_ADDED = 'The same one is added.'
