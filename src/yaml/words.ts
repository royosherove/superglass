import { show } from '../api/fields'
import { formatCount } from '../factory/words'
import { NAME } from '../name.mjs'
import { YAML_LIMITS } from './limits'
import type { YamlLimits } from './limits'
import type { YamlFault, YamlForm, YamlRefused } from './read'

/**
 * Every sentence of the reader of YAML. A text may be a stranger's: of the text itself only a key that stands
 * twice and the mark that a text may not begin with are said, each as the app says every text back.
 */

const FORMS: Record<YamlForm, string> = {
  anchor: 'an anchor (&name)',
  alias: 'an alias (*name)',
  tag: 'a tag (!name)',
  mergeKey: 'a merge key (<<)',
  document: 'a second document (a line of three dashes or three dots after the first line)',
  directive: 'a directive (a line that begins with %)',
  braces: 'braces with content ({ ... })',
  flowInFlow: 'brackets or braces inside brackets',
  flowOpen: 'brackets that are not closed on their line',
  multiLine: 'a text that goes on over several lines without | or >',
  tab: 'a tab at the start of a line',
  quotedKey: 'a key in quotation marks',
  questionKey: 'a key that begins with a question mark',
  blockHeader: 'a block header other than |, |-, > and >- (such as |+ or |2)',
}

const FAULTS: Record<Exclude<YamlFault, 'begins'>, string> = {
  quote: 'a quotation mark is not closed on its line',
  escape: 'it has an escape that YAML does not have',
  indent: 'its indentation fits no block above it',
  noKey: 'a key and its colon were expected',
  colon: 'a colon followed by a space or a tab is in a text that is not in quotation marks',
  after: 'something follows a value that has ended',
}

/** What each bound counts, as a sentence names it. */
const COUNTED: Record<keyof YamlLimits, string> = { letters: 'letters', lines: 'lines', depth: 'levels', values: 'values' }

/** Why a YAML text was not read: what follows "<file>, line <n>: ". `limits`: the bounds that the text was read with. */
export function yamlRefusedSaid(refused: YamlRefused, limits: YamlLimits = YAML_LIMITS): string {
  switch (refused.refused) {
    case 'form':
      return `this file uses ${FORMS[refused.form]}. ${NAME.display} does not read that form of YAML yet.`
    case 'twice':
      return `the key ${show(refused.key)} is written twice at one level.`
    case 'fault':
      return `this line cannot be read as YAML: ${refused.fault === 'begins' ? `a text may not begin with ${show(refused.mark ?? '')}` : FAULTS[refused.fault]}.`
    case 'bound':
      return `this file has more than ${formatCount(limits[refused.bound])} ${COUNTED[refused.bound]}.`
  }
}
