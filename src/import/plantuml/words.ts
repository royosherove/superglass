import { NAME } from '../../name.mjs'
import type { Importer } from '../result'
import { SEQUENCE_SAYS } from '../sequence/sequenceWords'
import type { OwnKey } from './kinds'
import { PLANTUML_LIMITS } from './limits'
import { SAID } from './said'

/** The middle of the sentence of a kind of diagram that is not opened. `yet`: it may be opened one day. */
const notOpened = (kind: string, yet = false): { why: string } => ({
  why: `is ${SAID.article} ${SAID.name} ${kind}, which ${NAME.display} does not open${yet ? ' yet' : ''}`,
})

/** Why a file is refused for a reason of this reader's own: the middle of its sentence, by the key of the refusal. */
export const REFUSALS: Readonly<Record<OwnKey, { why: string }>> = {
  sequence: { why: `is ${SAID.article} ${SAID.name} sequence diagram that holds no message` },
  mixed: { why: 'holds lines of a sequence diagram among those of another kind of diagram' },
  activity: notOpened('activity diagram', true),
  mindmap: notOpened('mind map', true),
  gantt: notOpened('Gantt chart'),
  otherKind: { why: `is ${SAID.article} ${SAID.name} diagram of a kind that ${NAME.display} does not open` },
  macros: { why: `draws with included files or macros, which ${NAME.display} does not read` },
  lines: { why: `holds more than ${PLANTUML_LIMITS.lines.toLocaleString('en-US')} lines, which is more than ${NAME.display} reads` },
}

/** What a diagram does not carry of a PlantUML file, in the kinds that are this reader's own: how one and how several are said. */
export const LEFT_OUT: NonNullable<Importer['leftOut']> = {
  members: { one: 'the fields and methods of 1 class, cut short', several: (n) => `the fields and methods of ${n} classes, cut short` },
  preprocessor: { one: '1 line of the preprocessor, not run', several: (n) => `${n} lines of the preprocessor, not run` },
  notes: { one: '1 note', several: (n) => `${n} notes` },
  descriptions: { one: 'the description of 1 state, cut short', several: (n) => `the descriptions of ${n} states, cut short` },
  tagLines: { one: '1 line that sets a tag or a style', several: (n) => `${n} lines that set tags or styles` },
  ...SEQUENCE_SAYS.leftOut,
}
