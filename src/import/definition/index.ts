import { applyOps } from '../../api/ops'
import { LEFT_OUT, definitionDrawn } from '../../definition/definitionDrawn'
import { READ_BOUNDS, TEXT_REFUSED, readDefinitionText } from '../../definition/definitionText'
import { loadMap } from '../../definition/map'
import { createDocument } from '../../model/defaults'
import { cleanText, cutTo } from '../../model/line'
import type { ArchDocument } from '../../model/types'
import { NAME } from '../../name.mjs'
import { drawingNameOf } from '../drawingName'
import { IMPORT_LIMITS } from '../limits'
import type { Importer } from '../result'
import { ENDING } from './definitionBounds'

/** Why a file is refused beside what the two readers of a definition refuse: it holds more letters than are read, or its drawing could not be made. */
export const NOT_OPENED = { letters: 'letters', notDrawn: 'notDrawn' } as const

const counted = (figure: number): string => figure.toLocaleString('en-US')
const NEVER_HELD = 'which a factory definition file never holds'
const TWO_BLANKS = 'indent each level with two blanks'

/** The name that the file says, as a diagram is named: on one line, cleaned, and no longer than a name may be. */
const nameSaid = (name: string): string => cutTo(cleanText(name, 'name').replace(/\s+/g, ' ').trim(), IMPORT_LIMITS.name).trim()

/** The name of the file as a diagram is named after it: without the whole ending of a definition file. */
function nameOfFile(fileName: string): string | undefined {
  const last = ENDING.slice(ENDING.lastIndexOf('.'))
  return drawingNameOf(fileName.toLowerCase().endsWith(ENDING) ? `${fileName.slice(0, -ENDING.length)}${last}` : fileName)
}

/** The bytes as text, where they are UTF-8. */
function textOf(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return undefined
  }
}

/**
 * The reader of a definition file that the app saved: the card, the line of stations and gates, the forms, the
 * platform, the product and the standing checks, drawn as the file says them. It is handed bytes and a name and nothing else. The
 * drawing is made whole or not at all, and what the file holds and the drawing does not is counted by its kind.
 * No word of the file stands in a refusal or a count: its words go into the name, the labels and the facts alone.
 */
export const importer: Importer = {
  async read(bytes, fileName) {
    const text = textOf(bytes)
    if (text === undefined) return { refused: { kind: 'notText' } }
    if (text.length > READ_BOUNDS.letters) return { refused: { kind: 'own', key: NOT_OPENED.letters } }
    const read = readDefinitionText(text)
    if ('refused' in read) return { refused: read.refused.kind === 'own' ? { kind: 'own', key: read.refused.key, line: read.refused.line } : { kind: 'own', key: NOT_OPENED.letters } }
    const base = createDocument()
    const drawn = definitionDrawn(read.head, await loadMap(), base.layers[0].id)
    if ('refused' in drawn) return { refused: drawn.refused }
    let doc: ArchDocument
    try {
      doc = applyOps({ ...base, name: nameSaid(drawn.name) || nameOfFile(fileName) || base.name }, drawn.operations).doc
    } catch {
      // What an operation says of its fault may quote the file: it is not handed on.
      return { refused: { kind: 'own', key: NOT_OPENED.notDrawn } }
    }
    const counts = { parts: 1, shapes: Object.keys(doc.nodes).length, connectors: Object.keys(doc.edges).length }
    // The line is the layer laid last: what a person adds next belongs on it.
    return { doc, counts, leftOut: drawn.leftOut.map(({ kind, count }) => ({ kind, count })), laidOut: false, layerInHand: doc.layers[doc.layers.length - 1].id }
  },
  leftOut: {
    [LEFT_OUT.name]: { one: '1 name too long for a label', several: (n) => `${n} names too long for a label` },
    [LEFT_OUT.otherMap]: { one: '1 map name, not the map in use', several: (n) => `${n} map names, not the map in use` },
    [LEFT_OUT.scopes]: { one: '1 scope that could not be drawn', several: (n) => `${n} scopes that could not be drawn` },
    [LEFT_OUT.constraints]: { one: '1 constraint that could not be drawn', several: (n) => `${n} constraints that could not be drawn` },
    [LEFT_OUT.prefer]: { one: '1 preference that could not be drawn', several: (n) => `${n} preferences that could not be drawn` },
    [LEFT_OUT.invariants]: { one: '1 standing check that could not be drawn', several: (n) => `${n} standing checks that could not be drawn` },
    [LEFT_OUT.bindsNoSlot]: { one: '1 difference for a slot not in the file', several: (n) => `${n} differences for slots not in the file` },
    [LEFT_OUT.checksBeyond]: { one: '1 standing check over the shape limit', several: (n) => `${n} standing checks over the shape limit` },
    [LEFT_OUT.headKey]: { one: '1 unknown key at the top of the file', several: (n) => `${n} unknown keys at the top of the file` },
    [LEFT_OUT.block]: { one: '1 block that is not laid out as slots', several: (n) => `${n} blocks that are not laid out as slots` },
    [LEFT_OUT.lineItem]: { one: '1 line item that could not be placed', several: (n) => `${n} line items that could not be placed` },
    [LEFT_OUT.gateNotThere]: { one: '1 line item with a gate not in the file', several: (n) => `${n} line items with a gate not in the file` },
    [LEFT_OUT.notASlot]: { one: '1 slot with no keys', several: (n) => `${n} slots with no keys` },
    [LEFT_OUT.noIs]: { one: '1 slot of no kind, drawn as a plain slot', several: (n) => `${n} slots of no kind, drawn as plain slots` },
    [LEFT_OUT.unknownIs]: { one: '1 unknown kind, drawn as a plain slot', several: (n) => `${n} unknown kinds, drawn as plain slots` },
    [LEFT_OUT.formNotOfTheMap]: { one: '1 form that its station does not take', several: (n) => `${n} forms that their stations do not take` },
    [LEFT_OUT.formKey]: { one: '1 unknown key of a form', several: (n) => `${n} unknown keys of forms` },
    [LEFT_OUT.slotKey]: { one: '1 unknown key of a slot or a line item', several: (n) => `${n} unknown keys of slots and line items` },
    [LEFT_OUT.partName]: { one: '1 part with a name that no file can hold', several: (n) => `${n} parts with names that no file can hold` },
    [LEFT_OUT.noText]: { one: '1 fact that says nothing', several: (n) => `${n} facts that say nothing` },
    [LEFT_OUT.factName]: { one: '1 fact whose name is too long', several: (n) => `${n} facts whose names are too long` },
    [LEFT_OUT.factValue]: { one: '1 fact whose text is too long', several: (n) => `${n} facts whose text is too long` },
    [LEFT_OUT.facts]: { one: '1 fact more than a shape holds', several: (n) => `${n} facts more than a shape holds` },
  },
  refusals: {
    [TEXT_REFUSED.tab]: { why: 'has a tab where a line begins', advice: TWO_BLANKS },
    [TEXT_REFUSED.control]: { why: 'holds a control character that is not written as an escape' },
    [TEXT_REFUSED.indent]: { why: 'has a line that is not indented by a step of two blanks', advice: TWO_BLANKS },
    [TEXT_REFUSED.twice]: { why: 'has a key that stands twice in one place' },
    [TEXT_REFUSED.anchor]: { why: `holds an anchor of YAML, ${NEVER_HELD}` },
    [TEXT_REFUSED.alias]: { why: `holds an alias of YAML, ${NEVER_HELD}` },
    [TEXT_REFUSED.tag]: { why: `holds a tag of YAML, ${NEVER_HELD}` },
    [TEXT_REFUSED.mergeKey]: { why: `holds a merge key of YAML, ${NEVER_HELD}` },
    [TEXT_REFUSED.severalLines]: { why: 'holds a text over several lines', advice: 'write it on one line in double quotes' },
    [TEXT_REFUSED.document]: { why: `holds the mark of a document of YAML, ${NEVER_HELD}` },
    [TEXT_REFUSED.directive]: { why: `holds a directive of YAML, ${NEVER_HELD}` },
    [TEXT_REFUSED.questionKey]: { why: `has a key behind a question mark, ${NEVER_HELD}` },
    [TEXT_REFUSED.commentBehind]: { why: 'has a comment behind a value', advice: 'put the comment on a line of its own' },
    [TEXT_REFUSED.goesOn]: { why: 'has a value that goes on in the next line', advice: 'write it on one line' },
    [TEXT_REFUSED.noValue]: { why: 'has a key or a dash with nothing beside it and nothing under it' },
    [TEXT_REFUSED.bareKey]: { why: 'has a key that is no plain word and stands in no quotes', advice: 'put the key in double quotes' },
    [TEXT_REFUSED.emptyKey]: { why: 'has a key with no letters' },
    [TEXT_REFUSED.noKey]: { why: 'has a line that names no key where a key belongs' },
    [TEXT_REFUSED.mixed]: { why: 'has keys and items of a list mixed in one place' },
    [TEXT_REFUSED.value]: { why: 'has a value that cannot be read', advice: 'put a text in double quotes' },
    [TEXT_REFUSED.levels]: { why: `holds more than ${counted(READ_BOUNDS.levels)} levels inside one another` },
    [TEXT_REFUSED.entries]: { why: `holds more than ${counted(READ_BOUNDS.entries)} entries in one place` },
    [TEXT_REFUSED.lines]: { why: `holds more than ${counted(READ_BOUNDS.lines)} lines` },
    [TEXT_REFUSED.lineLetters]: { why: `has a line of more than ${counted(READ_BOUNDS.lineLetters)} letters` },
    notADefinition: { why: 'does not begin by saying that it is a definition' },
    otherForm: { why: `is a definition in a form that this ${NAME.display} does not read` },
    [NOT_OPENED.letters]: { why: `holds more than ${counted(READ_BOUNDS.letters)} letters, which is more than ${NAME.display} reads of a factory definition file` },
    [NOT_OPENED.notDrawn]: { why: 'could not be drawn as a diagram' },
  },
}
