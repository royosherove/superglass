import path from 'node:path'
import { z } from 'zod'
import type { AppliedOps, ArchClient, CheckedDiagram } from '../cli/client'
import type { Context } from '../cli/command'
import { firstOf, toldOfSeveral, wayOver } from '../cli/commands/applySeveral'
import { diagramsOfRun, OF_THE_MAIN_DIAGRAM, PICTURES } from '../cli/commands/outputOfMany'
import type { DiagramOfRun } from '../cli/commands/outputOfMany'
import { CliError } from '../cli/errors'
import { fileNameOf, namesTaken, refuseTooMany } from '../cli/filesOfMany'
import { bytes as sizeOf, plural } from '../cli/format'
import { failsForAll, linesToLookAt, MOST_LINES, MOST_NAMED, oneByOne } from '../cli/many'
import type { Item, Pace, ToLookAt } from '../cli/many'
import { LINES_AT_MOST, saidOfSeveral } from '../cli/saidOfSeveral'
import type { SaidOfOne } from '../cli/saidOfSeveral'
import { pathInMarks, pathSaid } from '../cli/pathSaid'
import { exactId, forgivingId, idFound, inWorkspace } from '../cli/where'
import type { Where } from '../cli/where'
import { EXPORT_FORMATS, readSheetOptions, SHEET_CELLS_AT_MOST, SHEET_OPTIONS, viewsSaid } from '../server'
import type { ExportedFile, ExportFormat, ExportRequestOptions, ExportWhat, SheetOptions } from '../server'
import { PAGES_AT_MOST } from '../server/pagesAtOnce'
import { fixableSaid, operationWritten } from '../src/api'
import { saidTo } from '../src/api/checkShared'
import { copiesLeftSaid, readCopies } from '../src/api/copiesCheck'
import { idToCopy, show, showBare, showSome, showWhole } from '../src/api/fields'
import { updatesCopies } from '../src/api/originals'

/**
 * One call of a tool over several diagrams: `ids` in place of `id`. The diagrams are worked on by the runner of
 * the command line (cli/many), in their order; one that is refused does not stop the others. The answer is
 * short, because an agent keeps every word of it: a line that counts, then one line for each diagram that needs
 * a look, then what to send next.
 */

/** Which diagrams `ids` names. */
export type Ids = 'all' | readonly string[]

export const idsAsked = z
  .union([z.literal('all'), z.array(z.string().min(1)).min(1).max(MOST_NAMED)], { error: `"ids" takes a list of 1 to ${MOST_NAMED} diagrams, such as ["shop", "mill"], or the word "all".` })
  .optional()
  .describe('In place of "id": several diagrams, a list of ids or names, or "all" for every diagram of the workspace.')

/**
 * The several diagrams that a call asks for; undefined where it asks for one.
 * @throws Error where it gives both `id` and `ids`, or neither
 */
export function severalAsked({ id, ids }: { id?: string; ids?: Ids }): Ids | undefined {
  if (id !== undefined && ids !== undefined) throw new Error('Give "id" or "ids", not both: "id" is one diagram, "ids" is a list of them or "all".')
  if (id === undefined && ids === undefined) throw new Error('Give "id" for one diagram, or "ids" for several: a list of them or "all".')
  return ids
}

/** The id of a call that `severalAsked` found to be of one diagram. */
export const oneOf = (id: string | undefined): string => id ?? ''

/** Refuses the fields that hold for one diagram alone. `fields`: each with what was sent for it. */
export function refuseOfOne(fields: Readonly<Record<string, unknown>>): void {
  const sent = Object.keys(fields).filter((field) => fields[field] !== undefined)
  if (sent.length > 0) throw new Error(`${sent.map((field) => `"${field}"`).join(', ')} ${sent.length === 1 ? 'is' : 'are'} of one diagram: leave ${sent.length === 1 ? 'it' : 'them'} out, or ask for that diagram alone by its "id".`)
}

/** What a tool is handed for a call over several. */
export interface OverSeveral {
  client: ArchClient
  ids: Ids
  /** The ids are those of the workspace, as they lie there: none is tried as a name. */
  exact?: boolean
  /** Said under the refusal of a name that is no diagram's: where the names are listed. */
  way: string
  /** Ends the run where the caller has gone: no diagram is begun after it. */
  stop?: AbortSignal
}

/** How a call over several went. */
export interface Went<Answer> {
  /** Those that were done, in their order. `id`: as the workspace has it. */
  done: Array<{ id: string; answer: Answer }>
  /** A line for each that was not done. */
  refused: ToLookAt[]
  notTried: number
  /** One was refused for what the next would meet too, such as a server that has gone: not all were read. */
  forAll: boolean
}

/** The command's runner writes nothing here: what it answers is read, and said in the words of a tool. */
const SILENT: Context = {
  io: { out: () => undefined, err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: process.cwd(), home: '' },
  globals: {},
  json: true,
}

/** The diagrams that are asked for, each once, with the way that finds each. */
async function named({ client, ids, exact, way }: OverSeveral) {
  // Asked for a list of names too: a server that has gone is met here, before anything is done, and another is found.
  const listed = await client.list()
  if (ids !== 'all') return [...new Set(ids)].map((written) => ({ label: idToCopy(written), written, id: exact ? exactId(written) : forgivingId(written, way) }))
  if (listed.length === 0) throw new Error('There are no diagrams in the workspace.')
  return listed.map(({ id }) => ({ label: idToCopy(id), written: id, id: exactId(id) }))
}

/** The server as the command's readers take it: of its health they take the folder alone. */
const whereOf = (client: ArchClient, workspace = ''): Where => ({ kind: 'server', client, health: { workspace } as Extract<Where, { kind: 'server' }>['health'] })

/** Works on each item by the command's runner. Answers a line for each that was refused, and how many were not begun. */
async function ran(items: ReadonlyArray<{ label: string; run: () => Promise<void> }>, pace: Pace): Promise<Omit<Went<never>, 'done'>> {
  const each = items.map(({ label, run }): Item => ({ label, named: { label }, run: async () => run().then(() => ({ json: {}, text: '' })) }))
  const { json } = await oneByOne(SILENT, each, () => '', pace)
  const { results, notTried = 0 } = json as { results: Array<{ label: string; ok: boolean; error?: string; exit?: number }>; notTried?: number }
  const forAll = results.some(failsForAll)
  return { refused: results.flatMap(({ label, ok, error = '' }) => (ok ? [] : [{ label, said: error }])), notTried, forAll }
}

/** Works on each diagram that is asked for. One that two of the names find is worked on once. */
export async function severally<Answer>(over: OverSeveral, work: (id: string) => Promise<Answer>): Promise<Went<Answer>> {
  const done: Went<Answer>['done'] = []
  const items = (await named(over)).map(({ label, id }) => ({
    label,
    run: () => id.run(async (found) => {
      if (!done.some((one) => one.id === found)) done.push({ id: found, answer: await work(found) })
    }),
  }))
  return { done, ...(await ran(items, { stop: over.stop })) }
}

/** The answer of a call over several. @throws Error with the same words where nothing was done */
export function answerOf(head: string, done: number, lines: readonly string[]): string {
  const text = [head, ...lines].join('\n')
  if (done === 0) throw new Error(text)
  return text
}

export const notTriedSaid = (count: number): string => (count > 0 ? ` ${count} not tried.` : '')

/** What the check of one of several found, or undefined where there is nothing to look at. */
function checkSaid({ findings, checked, notChecked }: CheckedDiagram): string | undefined {
  const all = checked.length + notChecked.length
  const levels = notChecked.length === 0 ? plural(all, 'diagram') : `${checked.length} of ${plural(all, 'diagram')}`
  if (findings.length > 0) return firstOf(`${plural(findings.length, 'thing')} to look at (${levels})`, findings.map(({ diagram, message }) => `${diagram ? `[${diagram}] ` : ''}${saidTo('tool', message)}`))
  return notChecked.length === 0 ? undefined : `nothing to fix in ${levels}; the drawing is too large or too crowded to check whole, and check_diagram with "id" and "diagram" checks the others one at a time.`
}

/** `check_diagram` over several. */
export async function checkedSeveral(over: OverSeveral): Promise<string> {
  const { done, refused, notTried } = await severally(over, (id) => over.client.check(id))
  const looked = done.flatMap(({ id, answer }) => {
    const said = checkSaid(answer)
    return said === undefined ? [] : [{ label: idToCopy(id), said }]
  })
  const found = done.filter(({ answer }) => answer.findings.length > 0)
  const findings = found.reduce((sum, { answer }) => sum + answer.findings.length, 0)
  const partly = looked.length - found.length
  const parts = [
    ...(done.length > looked.length ? [`${done.length - looked.length} clean`] : []),
    ...(found.length > 0 ? [`${found.length} with ${plural(findings, 'thing')} to look at`] : []),
    ...(partly > 0 ? [`${partly} not whole`] : []),
    ...(refused.length > 0 ? [`${refused.length} not read`] : []),
  ]
  const fixable = found.filter(({ answer }) => (answer.fixable ?? 0) > 0)
  const fix = fixableSaid({ fixable: fixable.reduce((sum, { answer }) => sum + (answer.fixable ?? 0), 0), ...(fixable.some(({ answer }) => answer.fixableAtLeast) && { fixableAtLeast: true }) }, findings)
  const more = found.find(({ answer }) => answer.findings.length > 1)
  return answerOf(`${plural(done.length + refused.length, 'diagram')} checked: ${parts.join(', ')}.${notTriedSaid(notTried)}`, done.length, [
    ...linesToLookAt([...looked, ...refused.map(({ label, said }) => ({ label, said: `not done: ${said}` }))]),
    ...(more === undefined ? [] : [`All of one: check_diagram {"id": ${showWhole(more.id)}}`]),
    ...(fix === undefined ? [] : [`${fix}: apply_ops {${idsToCopy(fixable.map(({ id }) => id))}, "ops": [${operationWritten({ op: 'fix', everywhere: true })}]}${fixable.length > MOST_LINES ? ` (the first ${MOST_LINES} of ${fixable.length})` : ''}`]),
  ])
}

/**
 * `apply_ops` over several: the same batch on each, and each takes all of it or none. `apply` sends it to one.
 * `notedCopies`: the batch is for every diagram, so it follows only the copies that the workspace put in.
 */
export async function appliedSeveral(over: OverSeveral, ops: readonly unknown[], apply: (id: string, notedCopies: boolean) => Promise<AppliedOps>, dryRun: boolean): Promise<string> {
  const updates = updatesCopies(ops)
  const there = new Set(updates ? (await over.client.list()).map(({ id }) => id) : [])
  const { order, originals, refuseRing } = await wayOver(whereOf(over.client), ops, !updates ? [] : over.ids === 'all' ? [...there] : over.ids.map((one) => idFound(one, there) ?? one), there, SILENT.io.cwd)
  const { done, refused, notTried } = await severally(updates && order.length > 0 ? { ...over, ids: order, exact: over.ids === 'all' } : over, async (id) => {
    refuseRing(id)
    return apply(id, updates && over.ids === 'all')
  })
  const took = done.map(({ id, answer: { copies, ...applied } }) => ({ id, label: idToCopy(id), applied: { ...applied, copies: readCopies(copies) } }))
  const { head, lines, left } = toldOfSeveral(took, refused.map((one) => ({ ...one, id: one.label })), { ops, originals, dryRun, notTried })
  return answerOf(head, done.length, [...lines, ...(left.length > 0 ? [copiesLeftSaid(left, { door: 'mcp' })] : [])])
}

/** The field that names these diagrams in a call to copy. */
const idsToCopy = (ids: readonly string[]): string => (ids.length === 1 ? `"id": ${showWhole(ids[0])}` : `"ids": [${ids.slice(0, MOST_LINES).map(showWhole).join(', ')}]`)

/** A call over several diagrams, or over every level of them, that makes a picture or files. */
export interface OverLevels extends OverSeveral {
  /** Each diagram inside a shape too. */
  everyLevel: boolean
  /** The folder of the workspace. */
  workspace: string
}

/** Every diagram that the call is about, read by the reader of the command. One that cannot be read is among them, with why. */
async function levelsOfAll(over: OverLevels): Promise<DiagramOfRun[]> {
  const where = whereOf(over.client, over.workspace)
  const asked = (await named(over)).map(({ label, written, id }) => ({ label, named: { id: written }, open: async () => inWorkspace(where, id, SILENT.io.cwd) }))
  refuseTooMany(asked.length, 'diagrams')
  const diagrams = await diagramsOfRun(asked, over.everyLevel)
  refuseTooMany(diagrams.length, 'diagrams')
  return diagrams
}

/** Which part of the diagrams one picture shows, counted from 1. */
export interface Part {
  from?: number
  most?: number
}

/**
 * `screenshot_diagram` over several: ONE picture, for whoever looks at it pays for each. `options`: how each
 * diagram is looked at. `inFields`: a sentence on them in the words of the tool.
 */
export async function sheetOfSeveral(over: OverLevels, options: ExportRequestOptions, { from = 1, most = SHEET_CELLS_AT_MOST }: Part, inFields: (sentence: string) => string): Promise<{ png: Uint8Array; text: string }> {
  const taken = readSheetOptions(Object.fromEntries(Object.entries(options).filter(([key]) => SHEET_OPTIONS.some((option) => option === key))))
  const all = await levelsOfAll(over)
  if (from > all.length) throw new Error(`"from" is ${from}, and there ${all.length === 1 ? 'is 1 diagram' : `are ${all.length} diagrams`}.`)
  const cells = all.slice(from - 1, from - 1 + most)
  const last = from - 1 + cells.length
  const sheet = await over.client.sheet(cells.map(({ named: { id }, of }) => (of instanceof CliError ? { id } : { id: of.handle.id() ?? id, ...(of.inside === null ? {} : { diagram: of.inside.id }) })), taken, over.stop)
  const refused = sheet.cells.flatMap((cell, at) => (cell.ok ? [] : [{ label: cells[at].label, said: `not drawn: ${cells[at].of instanceof CliError ? cells[at].of.message : cell.error}` }]))
  const drawn = cells.find((_, at) => sheet.cells[at].ok)
  const which = cells.length === all.length ? plural(all.length, 'diagram') : `${from === last ? `Diagram ${from}` : `Diagrams ${from} to ${last}`} of ${all.length}`
  const inOrder = cells.map(({ label, of }) => (of instanceof CliError || of.inside === null || of.inside.name.trim() === '' ? label : `${label} ${show(of.inside.name)}`))
  const text = answerOf(`${which} in one picture, row by row: ${inOrder.join(', ')}.`, cells.length - refused.length, [
    ...linesToLookAt(refused),
    ...viewsSaid(sheet.cells.map((cell, at) => ({ label: cells[at].label, ...(cell.ok ? { seenFrom: cell.seenFrom } : {}) }))),
    ...saidOfSeveral(sheet.cells.flatMap((cell, at) => (cell.ok ? [{ label: cells[at].label, said: (cell.said ?? []).map(inFields) }] : []))),
    ...(last < all.length ? [`${all.length - last} more: the same call with "from": ${last + 1}.`] : []),
    ...(drawn === undefined || cells.length === 1 ? [] : [`One of them, larger: screenshot_diagram ${callOf(drawn, taken)}`]),
  ])
  return { png: sheet.bytes, text }
}

/** The fields that show one diagram, by itself, as the picture of several shows it, in a call to copy. */
const callOf = ({ named: { id, level } }: DiagramOfRun, { mode, view: camera }: SheetOptions): string =>
  `{"id": ${showWhole(id)}${level === undefined ? '' : `, "diagram": ${showWhole(level)}`}${mode === '2d' ? ', "view": "2d"' : ''}${camera === undefined ? '' : `, "camera": ${show(camera)}`}}`

/** Refuses what shows a part of a diagram, or a size, beside a picture of several. */
export function refuseOfOnePicture(fields: Readonly<Record<string, unknown>>): void {
  const sent = Object.keys(fields).filter((field) => fields[field] !== undefined)
  if (sent.length > 0) throw new Error(`One picture of several shows whole diagrams, each at one size: leave ${sent.map((field) => `"${field}"`).join(', ')} out.`)
}

/** What each file of an export of several is. */
export interface FilesAsked {
  format: ExportFormat
  /** What is exported, where it is not the diagram. */
  what: ExportWhat | undefined
  options: ExportRequestOptions & Record<string, unknown>
  /** Writes one file into the folder of the exports by the rules of that folder, and says where it stands. */
  written: (filename: string, make: () => Promise<{ bytes: Uint8Array }>) => Promise<string>
  /** What the answer says under the file of one, but from where it is seen, a sentence each. `id`: the drawing. */
  said: (client: ArchClient, id: string, file: ExportedFile, options: ExportRequestOptions) => Promise<readonly string[]>
}

/** A file of several as it was written. */
interface Wrote extends SaidOfOne, Pick<ExportedFile, 'camera' | 'seenFrom'> {
  at: string
  size: number
}

/**
 * What is said under the files of several: from where the camera "clearest" looks at each, as a sheet says it, and what
 * was said of each file. Of one file its camera is said whole.
 */
function saidOfFiles(files: readonly Wrote[]): string[] {
  if (files.length === 1) return [...(files[0].camera === undefined ? [] : [files[0].camera]), ...files[0].said]
  const views = viewsSaid(files)
  const [first] = files
  const alike = views.length === 0 && first?.seenFrom !== undefined && files.every(({ seenFrom }) => seenFrom === first.seenFrom) ? [`Each is seen from ${showBare(first.seenFrom)}.`] : []
  // A camera that is not the clearest says what it hides, and that is of one drawing.
  const said = files.map(({ label, camera, seenFrom, said }) => ({ label, said: [...(camera === undefined || seenFrom !== undefined ? [] : [camera]), ...said] }))
  return [...views, ...alike, ...saidOfSeveral(said, LINES_AT_MOST - views.length - alike.length)]
}

/** The options of an export that name something of ONE drawing, or one file. */
const OF_ONE_DRAWING = ['diagram', 'phase', 'take', 'script'] as const

/** Refuses what an export of several takes no part of. */
export function refuseOfOneFile({ everyLevel, path: file, format, what = 'diagram', options }: { everyLevel: boolean; path: string | undefined } & Omit<FilesAsked, 'written' | 'said'>): void {
  if (file !== undefined) throw new Error('"path" names one file. Leave it out: the files of several go into the exports folder, each named after its diagram.')
  refuseOfOne(Object.fromEntries(OF_ONE_DRAWING.map((key) => [key, options[key]])))
  if (!everyLevel) return
  if (format === 'pdf' || format === 'pptx') throw new Error(`A ${format} holds every level already, each in a section of its own: leave "everyLevel" out.`)
  if (what !== 'diagram' || OF_THE_MAIN_DIAGRAM.some((key) => options[key] !== undefined)) throw new Error('A scenario, a story and a movie are of the main diagram: leave "everyLevel" out.')
}

/** `export_diagram` over several: a file for each in one folder, named as the command names them. */
export async function exportedSeveral(over: OverLevels, { format, what, options, written, said }: FilesAsked): Promise<string> {
  const names = namesTaken()
  const wrote: Array<Wrote | undefined> = []
  const items = (await levelsOfAll(over)).map(({ label, named: { id: asked }, of }, at) => {
    if (of instanceof CliError) return { label, run: () => Promise.reject(of) }
    const id = of.handle.id() ?? asked
    const filename = fileNameOf(what === undefined || what === 'diagram' ? id : `${id}-${what}`, of.inside, EXPORT_FORMATS[format].extension)
    const other = names.take(filename, label)
    if (other !== undefined) return { label, run: () => Promise.reject(new Error(`its file would be ${pathInMarks(filename)}, which is the file of ${other}. Export it alone, with a "path".`)) }
    return {
      label,
      run: async () => {
        const ofThis = of.inside === null ? options : { ...options, diagram: of.inside.id }
        let file: ExportedFile | undefined
        const target = await written(filename, async () => (file = await over.client.export(id, format, ofThis)))
        if (file !== undefined) wrote[at] = { label, at: target, size: file.bytes.byteLength, camera: file.camera, seenFrom: file.seenFrom, said: await said(over.client, id, file, ofThis) }
      },
    }
  })
  const { refused, notTried } = await ran(items, { atOnce: PICTURES.includes(format) ? PAGES_AT_MOST : 1, stop: over.stop })
  const files = wrote.flatMap((file) => file ?? [])
  const into = files.length === 0 ? '' : ` into ${pathSaid(path.dirname(files[0].at))} (${sizeOf(files.reduce((sum, { size }) => sum + size, 0))})`
  const listed = files.length === 0 ? '' : `: ${showSome(files.map(({ at }) => path.basename(at)), showBare, MOST_LINES)}`
  return answerOf(`Wrote ${files.length} of ${plural(items.length, 'file')}${into}${listed}.${notTriedSaid(notTried)}`, files.length, [
    ...linesToLookAt(refused.map((one) => ({ label: one.label, said: `not done: ${one.said}` }))),
    ...saidOfFiles(files),
  ])
}
