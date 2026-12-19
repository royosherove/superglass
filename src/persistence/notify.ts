import { shortcutLabel } from '../commands/registry'
import { FORMAT } from '../drawio/firstElement'
import { saidAlone } from '../drop/words'
import { anyFileOf } from '../import/firstWords'
import type { ImportFormat } from '../import/format'
import { FORMATS } from '../import/formats'
import { HEAD, headKind } from '../factory/traces'
import { fileEndsRead } from '../model/fileEnds'
import { DocumentError } from '../model/validate'
import type { ParsedDocument } from '../model/validate'
import { NAME } from '../name.mjs'
import { useUI } from '../store/uiStore'
import type { Toast } from '../store/uiStore'
import { namedAsDiagram } from './fileName'
import { useKeeping } from './status'

/** What this module tells the person, and the wording its messages share. */

/** `action`: the id of the one command that the message offers. */
export function notify(message: string, tone: Toast['tone'] = 'info', action?: string): void {
  useUI.getState().toast(message, tone, action === undefined ? undefined : { action })
}

/** How much of the first repair a toast has room for. */
const REPAIR_EXCERPT = 160

/**
 * A sentence or two about repairs to follow "Opened X.", with its leading space; empty when nothing needed
 * repair. Given the list, it names the first repair rather than only counting: "2 problems were repaired"
 * alone leaves the person to guess whether something they care about is gone.
 */
export function repairNote(repairs: number, warnings: readonly string[] = []): string {
  if (repairs <= 0) return ''
  const counted = repairs === 1 ? ' 1 problem was repaired' : ` ${repairs.toLocaleString('en-US')} problems were repaired`
  const [first] = warnings
  if (!first) return `${counted}.`
  const excerpt = first.length > REPAIR_EXCERPT ? `${first.slice(0, REPAIR_EXCERPT - 1).trimEnd()}…` : first
  const named = `${excerpt}${/[.!?…]$/.test(excerpt) ? '' : '.'}`
  return repairs === 1 ? `${counted}: ${named}` : `${counted}. The first: ${named}`
}

/**
 * Keeps the list of what was repaired in the diagram now on the stage where the interface can show it
 * (`useKeeping.repairs`), and writes it to the console for whoever edits diagram files by hand.
 */
export function reportRepairs(parsed: ParsedDocument, label: string): void {
  if (parsed.repairs <= 0) return
  useKeeping.setState({
    repairs: { documentId: parsed.doc.id, label, warnings: [...parsed.warnings], repairs: parsed.repairs },
  })
  const more = parsed.repairs > parsed.warnings.length ? `\n(and ${parsed.repairs - parsed.warnings.length} more)` : ''
  console.warn(`${NAME.display} repaired ${label}:\n${parsed.warnings.map((w) => `- ${w}`).join('\n')}${more}`)
}

/** The list of what was repaired in the diagram on the stage, as plain text; empty when nothing was. */
export function repairList(): string {
  const report = useKeeping.getState().repairs
  if (!report) return ''
  const more = report.repairs > report.warnings.length ? `\n(and ${report.repairs - report.warnings.length} more)` : ''
  const count = report.repairs === 1 ? '1 problem was' : `${report.repairs.toLocaleString('en-US')} problems were`
  return `${count} repaired when ${report.label} was opened:\n\n${report.warnings.map((w) => `- ${w}`).join('\n')}${more}\n`
}

/** " (⌘S)" when the command has a shortcut, so advice to use it comes with the way to do it. */
function shortcutNote(commandId: string): string {
  const label = shortcutLabel(commandId)
  return label ? ` (${label})` : ''
}

/** " (⌘S)" when saving has a shortcut, so advice to save comes with the way to do it. */
export function saveShortcut(): string {
  return shortcutNote('file.save')
}

/** Why something failed, as a sentence for a toast. */
export function reason(error: unknown): string {
  // By shape rather than `instanceof Error`: the browser's own exceptions do not always pass that test.
  const text = typeof error === 'object' && error !== null ? (error as { message?: unknown }).message : error
  const message = typeof text === 'string' ? text.trim() : ''
  if (message === '') return 'Something unexpected went wrong.'
  return /[.!?)]$/.test(message) ? message : `${message}.`
}

/* ------------------------------------------------ a diagram that cannot be opened */

/** A picture, by the name of its file: picked in the Open dialog by mistake, it has an answer of its own. */
const PICTURE_NAME = /\.(svg|png|jpe?g|gif|webp|avif|bmp|ico|tiff?|heic)$/i
/** A run saved from Superglass says in its first lines whether it was recorded: `source` is written right after the format. */
const SAYS_RECORDED = /"source"\s*:\s*"recorded"/

/**
 * Whether the failure is that the text is not a diagram at all, or no longer one: nothing in it, not JSON, JSON
 * of some other kind. The parser's reason for these quotes the file and speaks of markers and tokens: it is for
 * the console (`logRefusal`), and the person is told in plain words what the thing is and what to do instead.
 */
export function isNotADiagram(error: unknown): boolean {
  if (!(error instanceof DocumentError)) return false
  return error.kind === 'empty' || error.kind === 'not-json' || error.kind === 'damaged' || error.kind === 'not-a-diagram'
}

/**
 * The toast for a file that could not be opened: what the file is, and what to do about it.
 *
 * @param file its name, and its type when the browser gave one
 * @param head the first characters of the file's text, where it was read: what tells a trace, and a recorded run saved from Superglass, whatever its file is named
 * @param formats the formats of other diagram tools that open as well: a file that is no diagram is offered each
 */
export function notOpened(file: { name: string; type?: string }, error: unknown, head = '', formats: readonly ImportFormat[] = FORMATS): string {
  if (!isNotADiagram(error)) return `Could not open ${saidAlone(file.name, 'the file')}. ${reason(error)}`
  const name = saidAlone(file.name, 'This file')

  const kind = (error as DocumentError).kind
  if (kind === 'damaged') return `${name} is ${NAME.withArticle} diagram, but the file is damaged or incomplete. Try another copy of it.`
  // A file that carries a diagram's name, or a second copy's, is not told to go and find one with that name.
  const instead = namedAsDiagram(file.name) ? 'Try another copy of it.' : `Open a file saved from ${NAME.display} (its name ends in ${fileEndsRead('drawing').join(' or ')}), or ${anyFileOf(formats)}.`
  if (kind === 'empty') return `${name} is empty, so there is no diagram in it. ${instead}`
  if (file.type?.startsWith('image/') || PICTURE_NAME.test(file.name)) {
    return (
      `${name} is a picture, not ${NAME.withArticle} diagram. ` +
      `To add it to the diagram, drop it on the stage or use Insert, Image${shortcutNote('insert.image')}.`
    )
  }
  // A trace of a real system is no diagram (docs/traces.md): in AI factory, where that door is, the way to it is
  // said too. What a file is, is told from what is in it: the head of its text says a trace whatever the file is
  // named (most are named .json), and so does a name of JSON lines. A recorded run saved from Superglass opens
  // through the same door, and its head says what it is; a simulated run saved from Superglass does not (that door
  // opens none), so it is told what it always was. Basic has no such row, and is told what it always was.
  const told = headKind(head)
  const recordedRun = told === 'run' && SAYS_RECORDED.test(head.slice(0, HEAD))
  const trace = (told === 'trace' || recordedRun || /\.(jsonl|ndjson)$/i.test(file.name)) && useUI.getState().appMode === 'factory'
  return `${name} is not ${NAME.withArticle} diagram. ${instead}${trace ? ' To open it as a recorded run: File, Open a recorded run.' : ''}`
}

/**
 * The toast for a file of another diagram tool where the part of the app that reads such files could not be
 * loaded: what did not load and what to do. `format`: the name of the file's format. The browser's own reason
 * names an address of the app, and is for the console (`logRefusal`).
 */
export const readerNotLoaded = (fileName: string, format: string = FORMAT): string =>
  `${saidAlone(fileName, 'This file')} was not opened, because the part of ${NAME.display} that reads ${format} files could not be loaded: try again, or reload the page.`

/**
 * Where a copy that was set aside can be had, as a message names it: the File menu's row (the commands module's
 * `file.downloadSetAside`, by its title).
 */
export const SET_ASIDE_ROW = 'File, Download the diagram that could not be opened'

/** Writes the exact reason a diagram was refused to the console, for whoever wants to know more than the toast says. */
export function logRefusal(what: string, error: unknown): void {
  console.warn(`${NAME.display} could not open ${what}: ${reason(error)}`)
}
