import type { DocumentSummary, OpResult } from '../src/api'
import { showLines } from '../src/api/fields'
import { KEPT_NAMED } from '../src/model/validate'
import type { KeptNamed } from '../src/model/validate'

/** Wording shared by the commands' plain-text output. */

/**
 * JSON as the command line prints it. JSON writes the controls before DEL as escapes and leaves every other mark
 * as it is: here each mark that a message writes out (`showLines`: what a terminal obeys and what no person
 * sees, but for the joiners and the selectors of an emoji) is written as its escape too (`\u009b`; a mark of two
 * halves as two). A parser reads the same value.
 */
export function jsonPrinted(json: string): string {
  return showLines(json)
}

/**
 * A value as the command line prints it in JSON: `null` for one that JSON does not write (nothing at all, a
 * function, a symbol). `indent`: as `JSON.stringify` takes it.
 */
export function jsonSaid(value: unknown, indent?: number): string {
  // The typings of JSON.stringify promise a text always: for a value that JSON does not write, nothing comes back.
  const json: string | undefined = JSON.stringify(value, null, indent)
  return jsonPrinted(json ?? 'null')
}

export function plural(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? '' : 's'}`
}

/** A name as the reader keeps one: only such a name is said, wherever the list came from. */
const KEPT_NAME = /^[A-Za-z][A-Za-z0-9]{0,39}$/

/**
 * What an answer says of the properties a reading kept, held to the bound of `keptNamed` wherever it came from:
 * the first `KEPT_NAMED` names, and how many there are in all. A server of an earlier version says no list, or
 * every name and no count: the names are then counted. A count that is no whole number, or less than the names
 * that stand there, is not believed.
 */
export function keptAnswered(answer: { keptProperties?: readonly string[]; keptPropertiesCount?: number } | undefined): KeptNamed {
  const names = Array.isArray(answer?.keptProperties) ? answer.keptProperties : []
  const count = answer?.keptPropertiesCount
  return { keptProperties: names.slice(0, KEPT_NAMED), keptPropertiesCount: typeof count === 'number' && Number.isSafeInteger(count) && count > names.length ? count : names.length }
}

/**
 * The one line that names the properties a reading kept without knowing them: by name, never by value. It is
 * no warning: the drawing is sound, and each property is written back by its value. It names the first
 * `KEPT_NAMED` in their order and says how many more there are. Nothing where none was kept.
 */
export function keptSaid(kept: { keptProperties?: readonly string[]; keptPropertiesCount?: number } | undefined): string | undefined {
  const { keptProperties, keptPropertiesCount } = keptAnswered(kept)
  const names = keptProperties.filter((name) => typeof name === 'string' && KEPT_NAME.test(name))
  if (names.length === 0) return undefined
  // A name that is not said is not counted either.
  const all = keptPropertiesCount - (keptProperties.length - names.length)
  const more = all - names.length
  return `Kept ${all.toLocaleString('en-US')} ${all === 1 ? 'property' : 'properties'} this copy does not know: ${names.join(', ')}${more > 0 ? ` and ${more.toLocaleString('en-US')} more` : ''}.`
}

/** Columns padded to line up; the last column is left ragged. */
export function table(header: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  const all = [header, ...rows]
  const widths = header.map((_, column) => Math.max(...all.map((row) => (row[column] ?? '').length)))
  return all
    .map((row) =>
      row
        .map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(widths[column])))
        .join('  ')
        .trimEnd(),
    )
    .join('\n')
}

/** `3 layers, 8 shapes, 7 connectors, 1 sub-diagram` */
export function counts(summary: DocumentSummary): string {
  const parts = [plural(summary.layers, 'layer'), plural(summary.shapes, 'shape'), plural(summary.connectors, 'connector')]
  if (summary.subDiagrams > 0) {
    parts.push(plural(summary.subDiagrams, 'sub-diagram'))
    const inside = summary.totalShapes - summary.shapes
    if (inside > 0) parts.push(`${plural(inside, 'shape')} inside them`)
  }
  return parts.join(', ')
}

export function bytes(size: number): string {
  if (size < 1000) return `${size} bytes`
  if (size < 1_000_000) return `${Math.round(size / 100) / 10} kB`
  return `${Math.round(size / 100_000) / 10} MB`
}

function ids(list: readonly string[] | undefined): string {
  return (list ?? []).join(', ')
}

/** The sentence an operation's result brings with it, without its full stop; undefined when it brings none. */
function said(result: OpResult): string | undefined {
  const sentence = result.say?.trim().replace(/\.$/, '')
  return sentence ? sentence : undefined
}

/** A sentence as a line of the answers has it, which begins small. */
const uncapped = (sentence: string): string => sentence.charAt(0).toLowerCase() + sentence.slice(1)

/** Where a connector's label stands along its line, after what the operation did: only where the operation put it there or turned it round. */
function labelPlace(result: OpResult): string {
  return result.labelAlong === undefined ? '' : `; its label stands ${result.labelAlong} of the way along its line`
}

/** What went with removed shapes, by id: ` (and 1 connector: e2 and 1 loop: h1)`; nothing where nothing went. */
function wentWith(result: OpResult): string {
  const went = ([[result.removedConnectors, 'connector'], [result.removedLoops, 'loop']] as const).flatMap(([gone, thing]) => (gone?.length ? [`${plural(gone.length, thing)}: ${ids(gone)}`] : []))
  return went.length > 0 ? ` (and ${went.join(' and ')})` : ''
}

/** What one operation did, as a line: `added shape n3 at 240,0`. */
export function resultLine(result: OpResult): string {
  switch (result.op) {
    case 'addLayer':
      return `added layer ${result.id}${said(result) ? `; ${said(result)}` : ''}`
    case 'updateLayer':
      return `updated layer ${result.id}${said(result) ? `; ${said(result)}` : ''}`
    case 'removeLayer': {
      const gone = [plural(result.removedShapes?.length ?? 0, 'shape'), plural(result.removedConnectors?.length ?? 0, 'connector')]
      // Its loops are said only where one went: "with 2 shapes, 1 connector and 1 loop".
      const all = result.removedLoops?.length ? `${gone.join(', ')} and ${plural(result.removedLoops.length, 'loop')}` : gone.join(' and ')
      return `removed layer ${result.id} (with ${all})${said(result) ? `; ${said(result)}` : ''}`
    }
    case 'addShape':
      return `added shape ${result.id}${result.position ? ` at ${result.position.x},${result.position.z}` : ''}${said(result) ? `; ${said(result)}` : ''}`
    case 'updateShape':
      return `updated ${result.ids ? plural(result.ids.length, 'shape') : `shape ${result.id}`}${said(result) ? `; ${said(result)}` : ''}`
    case 'updateWhere': {
      const matched = result.matched ?? result.ids?.length ?? 0
      if (matched === 0) return 'the rule matched nothing'
      const shown = (result.ids ?? []).slice(0, 12)
      return `changed ${matched} that matched the rule: ${shown.join(', ')}${matched > shown.length ? ` and ${matched - shown.length} more` : ''}${said(result) ? `; ${said(result)}` : ''}`
    }
    case 'removeShape':
      return `removed ${ids(result.ids)}${wentWith(result)}${said(result) ? `; ${said(result)}` : ''}`
    case 'moveToLayer':
      return `moved ${ids(result.ids)} to layer ${result.id}${said(result) ? `; ${said(result)}` : ''}`
    // A connector says what it did in a sentence only where an end says a shape inside, or no longer does.
    case 'connect':
      return `${said(result) ?? `added connector ${result.id}`}${labelPlace(result)}`
    case 'updateConnector':
      return `${said(result) ?? `updated connector ${result.id}`}${labelPlace(result)}`
    case 'removeConnector':
      return `removed connector ${result.id}`
    // A legend says its rows in its own sentence, after the zone that holds them.
    case 'addLegend':
      return `added legend ${result.id}${said(result) ? `; ${said(result)}` : ''}`
    // A loop's operation says what it did in its own sentence, by the two shapes of the loop.
    case 'addLoop':
      return said(result) ?? `added loop ${result.id}`
    case 'updateLoop':
      return said(result) ?? `updated loop ${result.id}`
    case 'removeLoop':
      return said(result) ?? `removed loop ${result.id}`
    // A Sankey's operation says what it made, laid or removed in its own sentence, by the id of the Sankey.
    case 'setSankey':
      return said(result) ?? `${result.created === false ? 'changed' : 'made'} Sankey ${result.id}`
    case 'removeSankey':
      return said(result) ?? `removed Sankey ${result.id}`
    // The settings say in a sentence what the file cannot: what is drawn now, a colour that is kept and not shown.
    case 'setSettings':
      return `changed the settings${said(result) ? `; ${said(result)}` : ''}`
    // A turn of notation says how many shapes turned, which stay and why, and what to send next.
    case 'setNotation':
      return said(result) ?? `turned ${plural(result.ids?.length ?? 0, 'shape')}`
    case 'rename':
      return result.id ? `renamed sub-diagram ${result.id}` : 'renamed the document'
    case 'createSubDiagram':
      return result.created === false ? `sub-diagram ${result.id} was already there` : uncapped(said(result) ?? `created sub-diagram ${result.id}`)
    // What was put where, and what stayed in the original, is said in its own sentence.
    case 'insertDiagram':
      return uncapped(said(result) ?? `put a copy of a diagram inside a shape as ${result.id}`)
    // What came to which copy, and what stays as it is here.
    case 'updateFromOriginal':
      return uncapped(said(result) ?? `brought ${result.ids?.length === 1 ? '1 copy' : `${result.ids?.length ?? 0} copies`} up to date`)
    case 'linkSubDiagram':
      return `${result.id ? `linked ${ids(result.ids)} to ${result.id}` : `unlinked ${ids(result.ids)}`}${said(result) ? `; ${said(result)}` : ''}`
    // A saved view says in a sentence that it was renamed, that it is the start view, or no longer is, and where a slow turn went.
    case 'saveView':
      return said(result) ?? `saved view ${result.id}`
    case 'removeView':
      return `removed view ${result.id}${said(result) ? `; ${said(result)}` : ''}`
    case 'layout': {
      if (result.kept) return 'left the arrangement as it is (the check finds nothing to fix)'
      // Named shapes: the operation says how many it arranged, or that it left them where they are. Only an arrangement has moves to count.
      const shapes = said(result)
      const head = shapes === undefined ? `arranged ${plural(result.layers?.length ?? 0, 'layer')}` : uncapped(shapes)
      if (!head.startsWith('arranged ')) return head
      return `${head} (moved ${plural(result.ids?.length ?? 0, 'shape')}${result.rerouted?.length ? `, chose sides for ${plural(result.rerouted.length, 'connector')}` : ''}${result.bent?.length ? `, bent ${plural(result.bent.length, 'connector')}` : ''}${result.labelsMoved?.length ? `, moved the words of ${plural(result.labelsMoved.length, 'connector')} along the line` : ''}${result.sidesResetCount ? `, ${plural(result.sidesResetCount, 'connector')} back on automatic sides` : ''}${result.spacing ? `, left room for 3D: "spacing": { "rank": ${result.spacing.rank}, "node": ${result.spacing.node} }` : ''})`
    }
    // Says itself (src/api/fixOperation.ts): how much went of how much, and what changed by its ids.
    case 'fix':
      return said(result) ?? `fixed ${plural(result.fixed ?? 0, 'thing')}`
    case 'setScenario':
      return `${result.created === false ? 'changed' : 'made'} scenario ${result.id}${said(result) ? `: ${said(result)}` : ''}`
    case 'removeScenario':
      return `removed scenario ${result.id}${said(result) ? `: ${said(result)}` : ''}`
    // A movie's operation says what it made, changed or removed in its own sentence, with the film's length.
    case 'setMovie':
      return said(result) ?? `set movie ${result.id}`
    case 'removeMovie':
      return said(result) ?? `removed movie ${result.id}`
    case 'setWorkKind':
      return `${result.created === false ? 'changed' : 'added'} the kind of work ${result.id}`
    case 'removeWorkKind':
      return `removed the kind of work ${result.id}${result.ids?.length ? ` (${ids(result.ids)} no longer name it)` : ''}`
    case 'setFactory':
      // "cover" and "picture", which an older script sends, say themselves (src/api/ops.ts); the hours alone are said here.
      return said(result) ?? 'set the office hours'
    // Says itself (src/factory/words/allIntended.ts): how many findings were marked on how many shapes, and what stays.
    case 'markIntended':
      return said(result) ?? 'marked findings as intended'
    // A decision's operation says which decision it recorded, changed or removed in its own sentence, by its tag.
    case 'setDecision':
      return said(result) ?? `${result.created === false ? 'changed' : 'recorded'} decision ${result.id}`
    case 'removeDecision':
      return said(result) ?? `removed decision ${result.id}`
    // A phase's operation says the phase by its id and its name, and what came of the things that named a removed one.
    case 'setPhase':
      return said(result) ?? `${result.created === false ? 'changed' : 'added'} phase ${result.id}`
    case 'removePhase':
      return said(result) ?? `removed phase ${result.id}`
    // These say what they did in a sentence of their own, where the ids alone do not: it is quoted.
    case 'mergeLayers':
      return said(result) ?? `merged ${plural((result.removedLayers?.length ?? 0) + 1, 'layer')} into ${result.id ?? 'one'}${result.ids ? ` (${plural(result.ids.length, 'shape')} moved)` : ''}`
    case 'splitLayer':
      return said(result) ?? `split a layer: the new layer is ${result.id ?? 'beside it'}${result.ids ? ` (${plural(result.ids.length, 'shape')} went to it)` : ''}`
    case 'adoptWhatIf':
      return said(result) ?? `wrote the what-if into the drawing${result.ids?.length ? ` (${ids(result.ids)})` : ''}`
    case 'wrapShapes':
      return said(result) ?? `wrapped ${plural(result.ids?.length ?? 0, 'shape')} in ${result.id ?? 'a new shape'}`
    case 'unwrapShape':
      return said(result) ?? `unwrapped ${plural(result.ids?.length ?? 0, 'shape')}`
    case 'moveInto':
      return said(result) ?? `moved ${plural(result.ids?.length ?? 0, 'shape')} into the diagram inside ${result.id ?? 'a shape'}`
    case 'copyShapes':
      return said(result) ?? `copied ${plural(result.ids?.length ?? 0, 'shape')}`
    case 'groupShapes':
      return `grouped ${plural(result.ids?.length ?? 0, 'shape')} as ${result.id}`
    case 'ungroupShapes':
      return `ungrouped ${plural(result.ids?.length ?? 0, 'shape')}`
    // Lining up says in its own sentence how many of the shapes moved; without it the line still counts them.
    case 'alignShapes':
      return said(result) ?? `moved ${plural(result.ids?.length ?? 0, 'shape')}`
    default:
      return String((result as { op: string }).op)
  }
}

/**
 * The sentence for a step that is not there, in the numbering of the command line and of the tools (1 is the
 * first; the server counts from 0). `option` is the option as its caller writes it (`--beat`, `"beat"`), `of`
 * the scenario in words, `instead` what to do when the run has no steps at all.
 */
export function noSuchStep(option: string, beat: number, steps: number, of: string, instead = '', following?: string): string {
  // While a piece of work is followed the steps are its own hops, as on the stage.
  if (following !== undefined) {
    const has = steps === 0 ? 'it has none' : `${steps} of them, and ${option} numbers them from 1${steps === 1 ? '' : ` to ${steps}`}`
    return `${option} ${beat} is not a step of ${of}: ${JSON.stringify(following)} is followed, and the steps are then its own hops: ${has}.`
  }
  if (steps === 0) return `${option} ${beat} is not a step of ${of}: no work travels in its run, so it has no steps.${instead}`
  return `${option} ${beat} is not a step of ${of}: its run has ${plural(steps, 'step')}, and ${option} numbers them from 1${steps === 1 ? '' : ` to ${steps}`}.`
}

/** The first letter in upper case, for the start of a sentence. */
export function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Pieces joined by spaces into lines that, with `indent` spaces before them, are no wider than `width`. */
function inLines(pieces: readonly string[], indent: number, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const piece of pieces) {
    if (line !== '' && indent + line.length + 1 + piece.length > width) {
      lines.push(line)
      line = piece
    } else {
      line = line === '' ? piece : `${line} ${piece}`
    }
  }
  if (line !== '') lines.push(line)
  return lines
}

/** Words as comma-separated lines no wider than `width`, each indented by `indent` spaces: for lists in help text. */
export function wrapped(words: readonly string[], indent: number, width: number): string {
  const pieces = words.map((word, index) => (index === words.length - 1 ? word : `${word},`))
  return inLines(pieces, indent, width)
    .map((text) => `${' '.repeat(indent)}${text}`)
    .join('\n')
}

/**
 * A sentence that the app says elsewhere, broken at its spaces into lines no wider than `width`: for help text
 * that quotes it. What stands in braces with no brace inside (an operation to copy) stays on one line, and a
 * brace that nothing closes is a word like any other. A control letter stands as a space: none reaches a terminal.
 */
export function sentenceInLines(said: string, width: number): string {
  return inLines(said.replace(/\p{Cc}/gu, ' ').match(/\{[^{}]*\}\S*|\S+/g) ?? [], 0, width).join('\n')
}
