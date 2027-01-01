import { realpathSync } from 'node:fs'
import path from 'node:path'
import { cameraRead, EXPORT_FORMATS, EXPORT_WHATS, isExportFormat, NAMES_OF_THE_FLAT_VIEW, notExportedAs, PARTS_OF_A_PICTURE, refuseSecondFile, SHAPES_OF_A_PICTURE, SHEET_CELLS_AT_MOST } from '../../server'
import type { ExportFormat, ExportRequestOptions, ExportWhat } from '../../server'
import { CLOSE_IN_ON_STEP, LABELS_ASKED, LABELS_NEVER_REACH, LABELS_WAYS, LAYERS_APART_WAY, ONLY_WAY, PHASE_WAY, isFlatView, isLabelsAsked, withLabelsAsked } from '../../server/pictureNames'
import { FACTORY_LENS_IDS, PICTURE_SIZE } from '../../src/api'
import { insideAsked, MAIN_DIAGRAM } from '../../src/api/asked'
import { LONGEST_SHOWN, show, showBare } from '../../src/api/fields'
import { heightOfPicture } from '../../src/api/heightOfPicture'
import { fileOfPhaseSaid } from '../../src/api/roadmapText'
import { SCRIPT_BOUNDS } from '../../src/api/takeScript'
import { NAMES_TO_THE_CAMERA } from '../../src/api/titlesBehind'
import { CAPTION_LIMIT } from '../../src/factory/story/captionFit'
import { pictureSize } from '../../src/files/pictureSize'
import { leftOutOfFolder } from '../../src/model/factoryFolder'
import { fileEndsRead } from '../../src/model/fileEnds'
import { jsonOf } from '../../src/model/line'
import type { ArchDocument } from '../../src/model/types'
import { DocumentError, parseDocument } from '../../src/model/validate'
import { FACTORY_FILE, folderNamed, folderOfDrawing, KEPT_FOLDER, leftOutByReason } from '../../src/openFactory'
import type { OpenedFile } from '../../src/openFactory'
import { folderByHand } from '../../src/openFactory/folderByHand'
import { BY_HAND, handFilesLines, handRefusedAnswer, handRefusedLines, handRefusedSaid } from '../../src/openFactory/handSaid'
import { kindOf } from '../../src/openFactory/undraw'
import { NAME, TECH } from '../../src/name.mjs'
import { compact, flag, keyValues, list, names, number, oneOf, text } from '../args'
import type { Parsed } from '../args'
import { ServerError } from '../client'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { writeDrawingAnew } from '../drawingLeft'
import { writeFactoryFolder } from '../factoryFolder'
import { fileExists, readSource, writeOutput } from '../files'
import { isReadWhole } from '../filesOfMany'
import { failureSaid, isPath, LONGEST_PATH, pathInMarks, pathSaid } from '../pathSaid'
import { isReadAsInstructions } from '../readAsInstructions'
import { noSuchStep, bytes as size, wrapped } from '../format'
import type { Io } from '../io'
import { toCopy } from '../toCopy'
import { commandName } from '../host/installed'
import { MOST_NAMED, oneAsked, placeTyped, SEVERAL_OPTIONS } from '../many'
import { expandHome, openDiagram } from '../where'
import type { DiagramHandle } from '../where'
import { asksForMany, MANY_OPTIONS, outputOfMany } from './outputOfMany'
import type { RunOfMany } from './outputOfMany'
import { SHEET_OPTION, sheetOfMany } from './sheetOfMany'
import { isNone, WORK_WORDS, workNamed } from './view'

/** The commands that turn a diagram into a file: export, and screenshot (a PNG, sized for looking at). */

const FORMATS = Object.keys(EXPORT_FORMATS) as ExportFormat[]
const WHATS = Object.keys(EXPORT_WHATS) as ExportWhat[]

/** The last two words as one, "a or b": a list of the help then reads "x, y, a or b". */
const lastTwoJoined = (words: readonly string[]): string[] => [...words.slice(0, -2), words.slice(-2).join(' or ')]

/** The keys of a table in a row of the help, on lines under the column of the row's words. */
const listedInRow = (words: readonly string[]): string => wrapped(lastTwoJoined(words), 25, 100).trimStart()

/** `.jpg` and `.jpeg` both mean JPEG; `.yml` and `.yaml` both mean the definition file; `.superglass.json` and `.json` both mean the document. */
export function formatFromFile(file: string): ExportFormat | undefined {
  const extension = path.extname(file).slice(1).toLowerCase()
  if (extension === 'jpg') return 'jpeg'
  if (extension === 'yml') return 'yaml'
  return isExportFormat(extension) ? extension : undefined
}

function viewMode(args: Parsed, command: string): '2d' | '3d' | undefined {
  const view = text(args, 'view')?.toLowerCase()
  if (view !== undefined && view !== '2d' && view !== '3d') {
    throw new UsageError(`--view must be 2d or 3d; got ${show(view)}. (For a camera angle or a saved view, use --camera.)`, command)
  }
  return view
}

/**
 * The run a picture, a video or a text is of, from the command line: the scenario, the part of it, a what-if, a
 * lens, a piece of work, and a step (numbered from 1 here, as the outline numbers them; the API counts from 0)
 * or a moment.
 */
function runOptions(args: Parsed, command: string): Partial<ExportRequestOptions> {
  const work = text(args, 'work')
  const named = work === undefined ? undefined : workNamed(work)
  if (work !== undefined && named === undefined) throw new UsageError(`--work must be one of ${WORK_WORDS.join(', ')}, or the number of a piece of work; got ${show(work)}.`, command)
  const beat = number(text(args, 'beat'), '--beat', { integer: true, min: 1 })
  const time = number(text(args, 'time'), '--time', { min: 0 })
  if (beat !== undefined && time !== undefined) throw new UsageError('Give either --beat (a step) or --time (a moment), not both.', command)
  const whatIf = text(args, 'what-if')
  return compact({
    scenario: text(args, 'scenario'),
    part: oneOf(text(args, 'part'), '--part', ['lead', 'load'] as const),
    whatIf: whatIf === undefined || isNone(whatIf) ? undefined : whatIf,
    lens: oneOf(text(args, 'lens'), '--lens', FACTORY_LENS_IDS),
    work: named,
    beat: beat === undefined ? undefined : beat - 1,
    time,
  })
}

/**
 * What `--option` reads, with the name of a recording as it was typed. A value is read as JSON first, so a name
 * whose letters are all digits, or digits around one e, reads as a number: the letters are handed on instead.
 */
function takeAsTyped(pairs: readonly string[], read: Record<string, unknown>): Record<string, unknown> {
  if (typeof read.take !== 'number') return read
  const typed = pairs.findLast((pair) => pair.slice(0, pair.indexOf('=')).trim() === 'take') ?? ''
  return { ...read, take: typed.slice(typed.indexOf('=') + 1) }
}

/** `--height auto`: the height of a picture is taken from the drawing. */
const heightIsAuto = (args: Parsed): boolean => text(args, 'height')?.trim().toLowerCase() === 'auto'

/** What shows a part of a drawing, or something else than the drawing: a height that is taken from the whole of it does not fit that. */
const NOT_THE_WHOLE = ['layer', 'shapes', 'phase', 'scenario', 'movie', 'second', 'scale'] as const

/** Whether the place of every shape is a number, in a drawing as it was sent. */
function placesAreNumbers(sent: ArchDocument): boolean {
  const inside = Object.values(sent.diagrams ?? {}).map((diagram) => diagram?.nodes)
  return [sent.nodes, ...inside].every((nodes) => Object.values(nodes ?? {}).every((node) => Number.isFinite(node?.position?.x) && Number.isFinite(node?.position?.z)))
}

/**
 * The drawing that a height is taken from. One that a server sent is held to what a file may hold before anything
 * is reckoned of it.
 * @throws CliError (exit 4) where the reader of files refuses it, or a place in it is no number
 */
async function drawingToMeasure(handle: DiagramHandle): Promise<ArchDocument> {
  const { document } = await handle.read()
  if (handle.kind !== 'server') return document
  const refused = (why: string): CliError => new CliError(`--height auto cannot measure what ${handle.server()} sent: ${why} Give a height of your own with --height <px>.`, EXIT.refused)
  if (!placesAreNumbers(document)) throw refused('the place of a shape in it is no number.')
  try {
    return parseDocument(document).doc
  } catch (error) {
    throw error instanceof DocumentError ? refused(error.message) : error
  }
}

/** The options with the height that fits the drawing at the width of the picture, as `--height auto` asks. */
async function withItsHeight(handle: DiagramHandle, format: ExportFormat, options: ExportRequestOptions, command: string): Promise<ExportRequestOptions> {
  if (!['png', 'jpeg', 'webp'].includes(format)) throw new UsageError(`--height auto is for a picture (png, jpeg or webp), not for ${format}.`, command)
  const beside = NOT_THE_WHOLE.find((key) => options[key] !== undefined)
  if (beside !== undefined || (options.what ?? 'diagram') !== 'diagram') throw new UsageError(`--height auto fits a picture of the whole diagram: leave ${beside === undefined ? '--what' : optionsInFlags(`"options.${beside}"`, command)} out.`, command)
  const document = await drawingToMeasure(handle)
  const width = options.width ?? WIDTH_OF_A_PICTURE
  // No number: the exporter refuses it, in its own words.
  if (typeof width !== 'number') return options
  const diagram = options.diagram === undefined || options.diagram === MAIN_DIAGRAM ? null : (insideAsked(document, options.diagram, '--in') ?? null)
  // As the picture draws them: names that it turns to the camera stand up out of the drawing.
  const drawn = isLabelsAsked(options.labelMode) ? withLabelsAsked(document, options.labelMode) : document
  const height = heightOfPicture(drawn, diagram, width, { flat: isFlatView({ mode: options.mode, camera: options.view, views: document.views }), camera: options.view, layerNames: options.layerNames !== false })
  return height === null ? options : { ...options, width, height }
}

/**
 * The options of an export, from the command line. Flags first; `--option key=value` wins over them. The camera has
 * two names there, `view` and `camera`: it is read here too, because the command asks where it stands before it sends.
 * @throws UsageError where the two differ
 */
export function exportOptions(args: Parsed, command: string): ExportRequestOptions {
  const pixels = { min: 16, max: 16384, integer: true }
  const pairs = list(args, 'option')
  const byKey = keyValues(pairs)
  const read = cameraRead<ExportRequestOptions>({
    ...runOptions(args, command),
    ...compact({
      mode: viewMode(args, command),
      view: text(args, 'camera'),
      width: number(text(args, 'width'), '--width', pixels),
      height: heightIsAuto(args) ? undefined : number(text(args, 'height'), '--height', pixels),
      scale: number(text(args, 'scale'), '--scale', { min: 0.1, max: 8 }),
      background: text(args, 'background'),
      theme: oneOf(text(args, 'theme'), '--theme', ['dark', 'light'] as const),
      diagram: text(args, 'in'),
      phase: text(args, 'phase'),
      layer: text(args, 'layer'),
      only: names(args, 'only'),
      layersApart: flag(args, 'layers-apart'),
      includeSubDiagrams: flag(args, 'include-inside'),
      includeView: flag(args, 'include-view'),
      perLayer: flag(args, 'per-layer'),
      duration: number(text(args, 'duration'), '--duration', { min: 0.1, max: 600 }),
      fps: number(text(args, 'fps'), '--fps', { min: 1, max: 120 }),
      movie: text(args, 'movie'),
      second: number(text(args, 'second'), '--second', { min: 0 }),
    }),
    // Only `export` has a recording to name: `screenshot` hands on what was read.
    ...(command === 'export' ? takeAsTyped(pairs, byKey) : byKey),
  })
  if ('refused' in read) throw new UsageError(optionsInFlags(read.refused, command, args), command)
  return read.options
}

/**
 * The options that put a run in a picture or a file, those that say which layer, which shapes or which phase a
 * picture shows, the two of a deck that do not go together, the recording or the script that a film is of, and what
 * the film of a kept recording shows, as a refusal names them, by the flags they are typed as in `command`. The
 * shapes to close in on and the way of the labels have a flag in `screenshot`; `export` takes them by their key, as
 * it takes the titles of a deck, the name of a recording and what its film shows. A script has a flag in `export`
 * alone. The size, the look and the camera of a picture and the diagram inside a shape are named by their flags
 * too; so are the pages of a file and the length of a video in `export`, which alone has flags for them.
 */
/** The width of a picture that `export` makes, where none is given: twice the stage. */
const WIDTH_OF_A_PICTURE = 2 * PICTURE_SIZE.width

/** The formats that are of no diagram, each with what a person types in its place. */
const NOT_OF_THE_DIAGRAM: Partial<Record<ExportFormat, string>> = { md: '--what story --format md', yaml: '--what definition --format yaml' }

/** The one format of the definition file. */
const [FORMAT_OF_THE_DEFINITION] = EXPORT_WHATS.definition.formats

/**
 * Whether the command line asks for the definition: by the flag --what, else by the key what of the last --option
 * that names it, read as the options are read. Nothing is refused here: a word that names no kind is said later.
 */
function definitionTyped(args: Parsed): boolean {
  const flagged = text(args, 'what')
  if (flagged !== undefined) return flagged.trim().toLowerCase() === 'definition'
  const pair = list(args, 'option').findLast((typed) => typed.slice(0, typed.indexOf('=')).trim() === 'what')
  return pair !== undefined && keyValues([pair]).what === 'definition'
}

/** The options that change what the film of a kept recording shows, typed by their keys, each with the value that changes it. */
const CHANGE_THE_FILM: Readonly<Record<string, boolean>> = { hover: false, pointer: true, canvasTools: true, labels: true }
/** The same as a person types them. */
const FILM_TYPED = Object.entries(CHANGE_THE_FILM).map(([key, value]) => `--option ${key}=${value}`)

/** An option of an export, as a sentence of the exporter names it. */
const SAID_BY_KEY = /"options\.(\w+)"/g

/** The flag of a key where the two are not one word. Two cross: the key view is --camera and the key mode is --view. */
const FLAG_OF_KEY: Readonly<Record<string, string>> = { whatIf: 'what-if', includeView: 'include-view', labelMode: 'labels', view: 'camera', mode: 'view', diagram: 'in', includeSubDiagrams: 'include-inside', perLayer: 'per-layer', layersApart: 'layers-apart' }

/** The flag of a key, where a command has one for it. */
const flagOf = (field: string): string => (Object.hasOwn(FLAG_OF_KEY, field) ? FLAG_OF_KEY[field] : field)

/** The keys whose own word is the flag of another key: --camera is of the key view, --labels of the key labelMode. */
const FLAG_OF_ANOTHER_KEY = ['camera', 'labels']

/** Whether `command` takes an option of an export by its key alone, with no flag of its own. */
function byKeyAlone(field: string, command: string): boolean {
  const { options } = command === 'screenshot' ? screenshotCommand : exportCommand
  return FLAG_OF_ANOTHER_KEY.includes(field) || !Object.hasOwn(options, flagOf(field))
}

/** The letters of a `key=value` that a shell hands on as they are, with no marks around it. */
const BARE_PAIR = /^[\w.=:#,%-]+$/

/**
 * What a person typed behind --option for each key of an export, as it is typed again: the key alone where its value
 * is long or is not for a shell. A key with steps (`viewport.width`) is one option, of all that was typed for it.
 */
function typedByKey(args: Parsed): ReadonlyMap<string, string> {
  const pairs = new Map(list(args, 'option').map((pair) => [pair.slice(0, pair.indexOf('=')).trim(), pair.trim()]))
  const typed = new Map<string, string>()
  for (const [key, pair] of pairs) {
    const [field] = key.split('.')
    const written = pair.length <= LONGEST_SHOWN && BARE_PAIR.test(pair) ? pair : toCopy(pair, key)
    typed.set(field, [...(typed.has(field) ? [typed.get(field)] : []), `--option ${written}`].join(' '))
  }
  const camera = typed.get('camera')
  if (camera !== undefined && !typed.has('view') && text(args, 'camera') === undefined) typed.set('view', camera)
  return typed
}

/** How the exporter names the size of a video, and the two options that give it on the command line. */
const SIZE_OF_THE_VIDEO = '"options.viewport" with "width" and "height"'
const SIZE_AS_TYPED = '--option viewport.width=1920 --option viewport.height=1080'

/** The option that takes some shapes of a picture, as `command` takes it, with the place of its value. */
const shapesAsTyped = (command: string): string => (byKeyAlone('shapes', command) ? '--option shapes=a,b' : '--shapes ...')

/** The option that turns the names to the camera, as `command` takes it. */
const namesToTheCamera = (command: string): string => (byKeyAlone('labelMode', command) ? '--option labelMode=billboard' : '--labels billboard')

/** A sentence of the exporter in the words of the command line. `args`: what was typed, where each option is named as it was typed. */
export function optionsInFlags(message: string, command: string, args?: Parsed): string {
  const typed = args === undefined ? undefined : typedByKey(args)
  return message.replaceAll(SIZE_OF_THE_VIDEO, SIZE_AS_TYPED).replaceAll(PARTS_OF_A_PICTURE, `${shapesAsTyped(command)} or --layer ...`).replaceAll(SHAPES_OF_A_PICTURE, `${shapesAsTyped(command)}, some at a time`).replaceAll(NAMES_TO_THE_CAMERA, namesToTheCamera(command)).replace(SAID_BY_KEY, (_all, field: string) => typed?.get(field) ?? (byKeyAlone(field, command) ? `--option ${showBare(field)}` : `--${flagOf(field)}`))
}

/** What the exporter says of a file, for whoever typed the command: by its flags, and with no word on labels that `screenshot` turned by itself. */
function saidOfFile(said: string, args: Parsed, command: string): string {
  const asked = command !== 'screenshot' || text(args, 'labels') !== undefined || keyValues(list(args, 'option')).labelMode !== undefined
  return optionsInFlags(asked ? said : said.split(NAMES_OF_THE_FLAT_VIEW).map((part) => part.trim()).filter((part) => part !== '').join(' '), command, args)
}

/** The endings of a file of a kind of export, each with its dot: the ones that the MCP server holds a file to. */
function endingsOf(format: ExportFormat): readonly string[] {
  if (format === 'jpeg') return ['.jpg', '.jpeg']
  return format === 'json' ? fileEndsRead('drawing') : [`.${EXPORT_FORMATS[format].extension}`]
}

/**
 * Where an export is written under its own name: in this folder and nowhere else. A server may have sent the
 * name, so it is held to what the app's own names are: read whole, with an ending of the kind that was asked for,
 * and for a Markdown export no name that agent programs read as their instructions.
 * @throws CliError (exit 4) when the name is not such a name of a file in the folder
 */
function inFolder(folder: string, name: string, format: ExportFormat): string {
  const where = path.resolve(folder, name)
  const refused = (why: string): CliError =>
    new CliError(`The server named the file ${show(name)}, which ${why}, so nothing was written: use --out <file> to name the file yourself.`, EXIT.refused)
  if (name === '' || name.length > LONGEST_PATH || path.dirname(where) !== path.resolve(folder)) throw refused('is not a file name')
  if (!isReadWhole(name)) throw refused('holds an invisible or control character or ends with a space or a dot')
  const endings = endingsOf(format)
  if (!endings.some((end) => name.toLowerCase().endsWith(end))) throw refused(`does not end in ${endings.join(' or ')}`)
  if (format === 'md' && isReadAsInstructions(name)) throw refused('agent programs read as their instructions')
  return where
}

async function exportTo(ctx: Context, args: Parsed, format: ExportFormat, out: string | undefined, options: ExportRequestOptions, command: string): Promise<Outcome | null> {
  if (out === '-' && ctx.json) throw new UsageError('--out - writes the file itself to standard output, so it cannot be combined with --json.', command)
  return exportOf(await openDiagram(oneAsked(args), ctx.globals, ctx.io), ctx, args, format, out, options, command)
}

/** The export of a diagram that is in hand. `run`: of one that makes several, what they share. */
async function exportOf(handle: DiagramHandle, ctx: Context, args: Parsed, format: ExportFormat, out: string | undefined, options: ExportRequestOptions, command: string, run?: RunOfMany): Promise<Outcome | null> {
  let file
  const asked = heightIsAuto(args) ? await withItsHeight(handle, format, options, command) : options
  if (asked !== options) await run?.stopHeard()
  try {
    file = await handle.export(format, asked, run?.by)
  } catch (error) {
    // A step that is not there. The exporter counts steps from 0; --beat numbers them from 1.
    const beat = number(text(args, 'beat'), '--beat', { integer: true, min: 1 })
    const { steps, following } = error instanceof Error ? (error as Error & { steps?: unknown; following?: unknown }) : { steps: undefined, following: undefined }
    const refused = (error instanceof ServerError || (error instanceof Error && error.name === 'ExportError')) && (error as Error & { status?: unknown }).status === 400
    // What the exporter refuses it names as the API takes it ("options.whatIf", "options.only"): whoever typed flags is told the flag.
    if (refused && (beat === undefined || typeof steps !== 'number')) throw new CliError(optionsInFlags((error as Error).message, command), EXIT.refused)
    if (beat === undefined || typeof steps !== 'number' || !(error instanceof ServerError || (error as Error).name === 'ExportError')) throw error
    const scenario = text(args, 'scenario')
    // While a piece of work is followed (--work) the steps are its own hops.
    const followed = typeof following === 'string' ? following : undefined
    throw new CliError(noSuchStep('--beat', beat, steps, scenario ? show(scenario) : 'the first scenario', ' Leave --beat out for a picture of the stage.', followed), EXIT.refused, { steps, ...(followed === undefined ? {} : { following: followed }) })
  }
  await run?.mayWrite()
  // A height that the person did not type is said, as the file has it: a browser may draw a very large one smaller.
  const sized = asked === options ? undefined : (pictureSize(file.bytes) ?? { width: asked.width, height: asked.height })
  const how = `${size(file.bytes.byteLength)}, ${sized === undefined ? '' : `${sized.width} x ${sized.height}, `}rendered ${file.renderer === 'browser' ? 'by the app in headless Chromium' : 'in Node'}`
  // Said under "Wrote ...", each on a line of its own: which phase the file is of, what it leaves out, and last where its camera stands.
  const said = file.said === undefined ? '' : saidOfFile(file.said, args, command)
  const under = [...(file.phase === undefined ? [] : [fileOfPhaseSaid(file.phase)]), ...(said === '' ? [] : [said])]
  if (file.camera !== undefined) under.push(file.camera)
  if (out === '-') {
    ctx.io.outBytes(file.bytes)
    ctx.io.err(`Wrote ${file.filename} to standard output (${how})`)
    for (const line of under) ctx.io.err(line)
    return null
  }
  const where = out === undefined ? inFolder(ctx.io.cwd, file.filename, format) : path.resolve(ctx.io.cwd, expandHome(out, ctx.io.home))
  // Asked before anything is written: a file that would be a diagram's second one in its folder. With no --out
  // that folder is the one where the person stands, whatever folder a server says its diagrams are in.
  refuseSecondFile(out === undefined ? ctx.io.cwd : handle.workspace(), where)
  const replaced = out !== undefined && (await fileExists(where))
  // Only --out is a name that the person typed: an export's own name never replaces a file, and the name of a
  // drawing's file in a run of several never replaces a drawing.
  const { target, left } = run !== undefined && format === 'json' ? await writeDrawingAnew(where, file.bytes) : { target: await writeOutput(where, file.bytes, { replace: out !== undefined }), left: false }
  return {
    json: { ...identity(handle), format, out: target, bytes: file.bytes.byteLength, ...sized, mime: file.mime, renderer: file.renderer, ...(file.phase === undefined ? {} : { phase: file.phase }), ...(said === '' ? {} : { said }), ...(file.camera === undefined ? {} : { camera: file.camera }), ...(left ? { unchanged: true } : replaced ? { replaced } : {}) },
    text: [left ? `Left ${pathSaid(target)} as it is: it holds this drawing already.` : `Wrote ${pathSaid(target)} (${how})`, ...under].join('\n'),
  }
}

/** One file of one diagram, or a file for each where the command line asks for several. */
function filesOrFile(ctx: Context, args: Parsed, format: ExportFormat, out: string | undefined, options: ExportRequestOptions, command: string): Promise<Outcome | null> {
  if (!asksForMany(args)) return exportTo(ctx, args, format, out, options, command)
  return outputOfMany(ctx, args, EXPORT_FORMATS[format].extension, { format, options, command, make: (handle, file, one, run) => exportOf(handle, ctx, args, format, file, one, command, run) })
}

/** What `export` says of `--script` before a server is asked. `source` is the file as a sentence names it, or "Standard input": no letter of what it holds is said. */
const SCRIPT = {
  recordingAlone: '--script goes with --what recording alone: it is the script that a film of a recording is made of.',
  orTake: 'A film is of a script (--script) or of a kept recording (--option take), not of both: leave one of the two out.',
  once: 'Give the script once: as --script <file>, or as --option script=<the steps>, not both.',
  flagOnce: 'Give --script once: a film is made of one script.',
  none: (source: string, why: 'is empty' | 'is not JSON'): string => `${source} ${why}, so no script was sent: --script takes a file that holds the steps as JSON, or - for a script that is piped in.`,
  tooLarge: (source: string): string => `${source} is too large for a script, so no script was sent: a script is ${SCRIPT_BOUNDS.bytes / (1024 * 1024)} MB of text at the most.`,
}

/** Whether a text weighs more than the server takes of a script. A letter is a byte at the least, so a text of more letters is not measured again. */
const weighsMoreThanAScript = (held: string): boolean => held.length > SCRIPT_BOUNDS.bytes || Buffer.byteLength(held, 'utf8') > SCRIPT_BOUNDS.bytes

/**
 * The script that `--script` names, as its file or standard input holds it: read by the one reader of a text
 * given as a file, and handed on as the JSON that it is. The server reads the script: only a text that cannot be
 * sent, or that weighs more than the server takes of a script, is refused here. The text is weighed before it
 * is read as JSON: the time that reading takes is then bounded by the weight.
 * @throws CliError (exit 4) when the text weighs more than a script may, UsageError when it is empty or no JSON, and whatever `readSource` throws
 */
async function scriptFrom(io: Io, source: string): Promise<unknown> {
  const { text: held, label } = await readSource(io, source)
  if (weighsMoreThanAScript(held)) throw new CliError(SCRIPT.tooLarge(label), EXIT.refused)
  if (held.trim() === '') throw new UsageError(SCRIPT.none(label, 'is empty'), 'export')
  try {
    return jsonOf(held)
  } catch {
    throw new UsageError(SCRIPT.none(label, 'is not JSON'), 'export')
  }
}

/** The lines of help the two commands share: the run a picture or a video shows. */
/** A sentence of the tools' descriptions, said the command line's way: "shapes" is --shapes. */
const inFlags = (words: string): string => words.replace(/"(shapes|scenario)"/g, '--$1')

/** An option's row of the help: its words on lines of 100 characters, each line after the first under the first's words. */
/** Said under --camera by both helps: what a camera does where the flat view is asked too. */
const CAMERA_IS_OF_THE_3D_VIEW = '                         (of the 3D view: for the flat picture give --view 2d alone)'

/** The options of docs/api.md that have no flag and no example in the row of --option: the help of export names them by their keys, and the page says what each does. */
const MORE_OPTIONS = ['labelMode', 'framing', 'padding', 'title', 'motion', 'settle', 'timeout']
const MODEL_OPTIONS = ['sheets', 'labels', 'base']
export const OPTIONS_BY_KEY_ALONE = [...MORE_OPTIONS, ...MODEL_OPTIONS]

function optionRow(option: string, words: string): string {
  const lines = ['']
  for (const word of words.split(' ')) {
    const line = lines[lines.length - 1]
    if (line !== '' && 25 + line.length + 1 + word.length > 100) lines.push(word)
    else lines[lines.length - 1] = line === '' ? word : `${line} ${word}`
  }
  return `  ${option.padEnd(23)}${lines.join(`\n${' '.repeat(25)}`)}`
}

const RUN_HELP = `  --scenario <name>      a scenario (its name or id): with it a picture or a video shows the AI factory's
                         stage with that scenario's run on it
  --part <part>          with a scenario: lead (its first piece of work alone) or load (everything it sends)
  --what-if <name>       with a scenario: one of its what-ifs, by name or id
  --lens <lens>          with a scenario: what the shapes show and what is lit, with its legend, one of
${wrapped(FACTORY_LENS_IDS, 25, 100)}
  --work <which>         with a scenario: the piece of work to follow: ${WORK_WORDS.join(', ')},
                         or its number
  --beat <n>             with a scenario: the step to show (1 is the first, and the default)
  --time <seconds>       with a scenario: the moment to show instead of a step
  --movie <name>         a movie (its name or id; default: the first): its film, or with --second a picture of it
  --second <seconds>     with a movie: the second of the film to make ONE picture of (a .png)`

const SHARED_OPTIONS = {
  scenario: { type: 'string' },
  part: { type: 'string' },
  'what-if': { type: 'string' },
  lens: { type: 'string' },
  work: { type: 'string' },
  beat: { type: 'string' },
  time: { type: 'string' },
  movie: { type: 'string' },
  second: { type: 'string' },
  out: { type: 'string', short: 'o' },
  view: { type: 'string' },
  camera: { type: 'string' },
  width: { type: 'string' },
  height: { type: 'string' },
  scale: { type: 'string' },
  background: { type: 'string' },
  theme: { type: 'string' },
  in: { type: 'string' },
  phase: { type: 'string' },
  layer: { type: 'string' },
  only: { type: 'string' },
  'layers-apart': { type: 'boolean' },
  option: { type: 'string', multiple: true },
  ...MANY_OPTIONS,
} as const

/** What both helps say first of a command over several. */
const severalFirst = (inOne: string): string => `Several: name them, or --all. Every diagram inside a shape: --every-level.
All in one picture: ${inOne}. A PDF holds every level already.`

/** How a run over several goes, in both helps. `each`: what is written for each; `stands`: what else holds for a file that stands. */
const severalHelp = (each: string, stands = ''): string => `For several, --out names a folder. ${each}
shop.png, and shop--g1-inside-the-till.png for the diagram g1 inside a shape of it. A file of that name is
replaced, so give another view another folder.${stands} Pictures are drawn up to four at a time, from a folder (--dir) as
by a running server. Each is said as it is done; one that fails is said in its place and the others are made. The
last line counts them. The exit code is that of the first that was not made: 3 no such diagram, 4 refused, 1 the
drawing of it failed. Where no server answers, or no Chromium starts at all, the run stops there with 5.`

/** The rows of --all and --every-level in the help of both commands. */
const SEVERAL_ROWS = `  --all                  every diagram of the workspace, in the order of the command "list"
  --every-level          each drawing, then every diagram inside its shapes, one file for each`

/** What both helps say of --json. */
const SEVERAL_JSON = `for several { of, done, failed, results }: an entry of results is that
                         answer with ok: true and, of a diagram inside a shape, its level and name;
                         or { id, ok: false, error, exit }; notTried and stopped where it ended early`

/** The row of --only in the help of both commands. */
const ONLY_ROW = optionRow('--only <a,b,…>', ONLY_WAY)

/** The row of --layers-apart in the help of both commands. */
const LAYERS_APART_ROW = optionRow('--layers-apart', LAYERS_APART_WAY.replace('true draws', 'draws').replace('false draws', '--no-layers-apart draws'))

/** The row of --phase in the help of both commands. */
const PHASE_ROW = optionRow('--phase <name>', PHASE_WAY)

/** The row of --script in the help of export. */
const SCRIPT_ROW = optionRow(
  '--script <file|->',
  'with --what recording: the film of a script in place of a kept recording. The file holds its steps as JSON: [{ "at": seconds, "actions": [ … ] }], each action as view --actions takes one; - reads them from standard input',
)

const exportCommand: Command = {
  name: 'export',
  group: 'Output',
  summary: `export to ${lastTwoJoined(FORMATS).join(', ')}`,
  usage: `${NAME.command} export <diagram> [<diagram> ...] | --all [--every-level] --format <format> --out <file or folder> [--what ${[...WHATS, KEPT_FOLDER.what].join('|')}] [--scenario <name>] [options]`,
  help: `${severalFirst(`"${NAME.command} screenshot" with --sheet`)}

Renders the diagram to a file; or, with --what, the story of a scenario, the results of its run, the trace
of a piece of work, the factory as text, the bottleneck of its load, the design document as text, the
list of the recordings that the server keeps of the drawing, or one of those recordings as a film.

  json, svg, pptx                  made directly, in Node: no browser needed
  md                               Markdown, with --what story, results, trace, factory, bottleneck,
                                   document or recording: written directly, no browser needed
  yaml                             the definition file, with --what definition: written directly
  pdf, png, jpeg, webp             rendered by the web app in headless Chromium: what the export dialog gives.
  gif, mp4, webm, glb              Needs the app built ("npm run build") and Chromium
                                   ("${NAME.command} doctor" gives the line that adds it). A PowerPoint
                                   with --include-view and the slides of a story are rendered this way too.

  --what diagram                   the diagram (the default): every format but md and yaml
  --what story                     the scenario told step by step: mp4, webm, gif, pptx, pdf, md
  --what results                   the run of its load: png, mp4, md
  --what trace                     what happened to one piece of work (--work), or one line for each: md
  --what factory                   the factory as text: how the drawing is read, and what is left to fix: md
  --what bottleneck                the one place that limits how much the load gets done, the things to try
                                   and what was tried, as text for a person: md
  --what movie                     the film of a movie (--movie), as the Movie view plays it: mp4, webm, gif;
                                   ONE picture of the film at --second: png
  --what recording                 the recordings that the server keeps of the drawing, the one made last
                                   first: the name, the time, the length and the weight of each: md. Or
                                   the film of ONE, as it was recorded: mp4, gif, webm; the one made last
                                   or the one that --option take=<name> names. It needs a server on this
                                   computer. No other option goes with the list
  --what open-factory --dry-run    the factory folder that the drawing was made from: which files a changed
                                   fact or a renamed shape changes and which folder or file moves (--json:
                                   each path with its size); nothing is written, no --format or --out. A
                                   drawing made by hand with the pack says the files that would be
                                   written, or by name each shape that stops it
  --what open-factory --out <folder>
                                   writes that folder into <folder>, with the facts and the names that you
                                   changed, and says what it wrote; a file there that differs is written
                                   over only with --replace, and nothing is deleted. A drawing made by hand
                                   is written into a new or an empty folder alone, and never over a file
  --what document                  the design document of the whole drawing, its text alone: every scenario
                                   (eight at the most), each run as the document runs it; no other
                                   option goes with it: md
  --what definition                the drawing as a definition file: the card, the stations, the gates and
                                   the slots with what they need; no other option goes with it: yaml

${severalHelp('A file for each, in the format of --format:', ` A drawing (json) replaces
none: a file that holds it already is left and counts as written, and one that holds something else is left and
said. The last line says how many texts (svg, md, yaml) were replaced.`)}

Arguments
${DIAGRAM_ARGUMENT}

Options
  --format <format>      ${listedInRow(FORMATS)}
                         (default: from the extension of --out; yaml with --what definition)
  --what <what>          ${listedInRow(WHATS.map((what) => (what === 'diagram' ? 'diagram (default)' : what)))}
${RUN_HELP}
${SEVERAL_ROWS}
  -o, --out <file>       where to write it, replacing a file that is there (default: a new file
                         with the diagram's name in the current folder);
                         - writes it to standard output; with --what open-factory, the folder
                         that the files are written into
  --replace              with --what open-factory --out: write over the files there that differ
                         (a drawing made from a folder alone; never one made by hand)
  --view <2d|3d>         pictures and video: the flat view from above, or the 3D view (default 3d)
  --camera <name>        pictures and video: iso (default), top, front, side, clearest (from where the
                         fewest shapes, names and labels are hidden), or a saved view's name or id
${CAMERA_IS_OF_THE_3D_VIEW}
  --width <px>           pictures and video: size in pixels (pictures default to 3200 x 2000, video
  --height <px>          to 1920 x 1080, a gif to 960 x 540)
  --height auto          pictures: the height that fits the drawing at this width, flat and in 3D
  --scale <n>            pictures: a multiple of the 1600 x 1000 stage instead of a size (default 2)
  --background <colour>  document (default), transparent, or #rrggbb
  --theme <dark|light>   the app's own theme: a picture keeps the colours of the drawing, so it is the same
  --include-inside       pptx, pdf: a section for each diagram inside a shape (the default;
                         --no-include-inside leaves them out)
  --include-view         pptx, pdf: open with a picture of the 3D view (pdf: the default; pptx: off, and
                         turning it on renders the deck in the browser). --no-include-view leaves it out.
  --per-layer            pptx, pdf: a slide or page per layer (the default; --no-per-layer for one only)
  --duration <seconds>   video: length of the clip
  --fps <n>              video: frames per second
  --in <sub-diagram>     export the diagram inside a shape: its id (g1) or its name
${PHASE_ROW}
  --layer <layer>        export one layer alone, by name or id
${ONLY_ROW}
${LAYERS_APART_ROW}
${SCRIPT_ROW}
  --option <key=value>   any other export option of docs/api.md, repeatable: --option quality=0.9
                         --option pageSize=a4 --option embedFont=false --option viewport.width=1200
                         --option fontFace=Calibri (pptx: the font of all text)
                         --option slideTitles=false (pptx: no title slide and no titles on the slides)
                         --option shapes=a,b (a picture that closes in on these shapes, by id or label)
                         --option projection=orthographic (a 3D picture without perspective)
                         --option layerNames=false (3D, or flat with the layers apart: no layer names; the sheets stay;
                         larger names in 3D: apply { "op": "setSettings", "layerFontSize": 28 })
                         --option runNumbers=false (a story: no times, waits or costs, which the app works out)
                         ${FILM_TYPED.slice(0, 3).join(' ')}
                         ${FILM_TYPED.slice(3).join(' ')}
                         (the film of a kept recording shows what the pointer brought up;
                         hover=false leaves it out; the arrow at the pointer, the tools of the
                         canvas, the phase and the command are each off where left out)
                         others by key: ${MORE_OPTIONS.join(', ')}
                         and for a 3D model: ${MODEL_OPTIONS.join(', ')}

${GLOBAL_HELP}
                         (with --json: { out, format, bytes, mime, renderer };
                         ${SEVERAL_JSON})

Examples
  ${NAME.command} export checkout --format svg --out checkout.svg
  ${NAME.command} export --all --format svg --out drawings
  ${NAME.command} export checkout --out checkout.pptx --no-include-inside
  ${NAME.command} export checkout --out checkout.png --view 2d --width 1920 --height 1080
  ${NAME.command} export ./checkout${TECH.drawing.written} --out checkout.gif --duration 4 --width 960 --height 540
  ${NAME.command} export checkout --format svg --out - > checkout.svg
  ${NAME.command} export ticket-line --what story --scenario "Ticket to pull request" --format md --out story.md
  ${NAME.command} export ticket-line --what results --scenario "A busy day" --what-if "A second reviewer" --format md --out -
  ${NAME.command} export ticket-line --what trace --scenario "A busy day" --work slowest --format md --out trace.md
  ${NAME.command} export review-bottleneck --what bottleneck --scenario "One pull request in a busy week" --format md --out bottleneck.md
  ${NAME.command} export ticket-line --what movie --movie "Launch film" --out launch.mp4
  ${NAME.command} export ticket-line --what document --format md --out design.md
  ${NAME.command} export one-station --what definition --out one-station.definition.yaml
  ${NAME.command} export ticket-line --what recording --format md --out -
  ${NAME.command} export ticket-line --what recording --option take=3f9a1c07b2d84e65a0c1f7d29e4b8a36 --out film.mp4
  ${NAME.command} export ticket-line --what recording --script tour.json --out tour.mp4`,
  options: {
    ...SHARED_OPTIONS,
    format: { type: 'string', short: 'f' },
    what: { type: 'string' },
    'dry-run': { type: 'boolean' },
    replace: { type: 'boolean' },
    'include-inside': { type: 'boolean' },
    'include-view': { type: 'boolean' },
    'per-layer': { type: 'boolean' },
    duration: { type: 'string' },
    fps: { type: 'string' },
    script: { type: 'string', multiple: true },
  },
  positionals: [1, MOST_NAMED],
  fewerWith: Object.keys(SEVERAL_OPTIONS),
  run: async (ctx, args) => {
    const many = asksForMany(args)
    if (text(args, 'what') === KEPT_FOLDER.what) {
      if (many) throw new UsageError(`--what ${KEPT_FOLDER.what} writes the folder of one drawing: name one, without --all and --every-level.`, 'export')
      return keptFolderListed(ctx, args)
    }
    if (flag(args, 'dry-run') !== undefined) throw new UsageError(KEPT_FOLDER.dryRunAlone, 'export')
    if (flag(args, 'replace') !== undefined) throw new UsageError(KEPT_FOLDER.replaceAlone, 'export')
    const out = text(args, 'out')
    const written = text(args, 'format')?.toLowerCase()
    const said = written === 'jpg' ? 'jpeg' : (written ?? (many || out === undefined || out === '-' ? undefined : formatFromFile(out)))
    // The definition has one format, so the kind alone says it.
    const format = said ?? (definitionTyped(args) ? FORMAT_OF_THE_DEFINITION : undefined)
    if (format === undefined) {
      if (many) throw new UsageError(`Say which format the files have: --format ${FORMATS.join('|')}.`, 'export')
      throw new UsageError(`Say which format: --format ${FORMATS.join('|')}, or give --out a file name with one of those extensions.`, 'export')
    }
    if (!isExportFormat(format)) throw new UsageError(`--format must be one of ${FORMATS.join(', ')}; got ${show(format)}.`, 'export')
    const options = exportOptions(args, 'export')
    // What is exported, and whether it has that format (the table of the export dialog): a usage error lists the formats there are.
    const what = oneOf(text(args, 'what'), '--what', WHATS) ?? (typeof options.what === 'string' && WHATS.includes(options.what) ? options.what : 'diagram')
    if (!EXPORT_WHATS[what].formats.includes(format)) {
      const typedInstead = what === 'diagram' ? NOT_OF_THE_DIAGRAM[format] : undefined
      throw new UsageError(typedInstead === undefined ? `--what ${what}: ${notExportedAs(what, format)}` : `${notExportedAs(what, format)} As in: ${typedInstead}.`, 'export')
    }
    if (what !== 'diagram') options.what = what
    const [script, ...again] = list(args, 'script')
    if (script !== undefined) {
      if (what !== 'recording') throw new UsageError(SCRIPT.recordingAlone, 'export')
      if (again.length > 0) throw new UsageError(SCRIPT.flagOnce, 'export')
      if (options.take !== undefined) throw new UsageError(SCRIPT.orTake, 'export')
      if (options.script !== undefined) throw new UsageError(SCRIPT.once, 'export')
      options.script = await scriptFrom(ctx.io, script)
    }
    return filesOrFile(ctx, args, format, out, options, 'export')
  },
}

/** The folder that stands at `where` once each link on the way to it is followed, where that is another path; undefined where it is the same, or where the system does not say. */
function behindLinks(where: string): string | undefined {
  try {
    const real = realpathSync(where)
    return real === where ? undefined : real
  } catch {
    return undefined
  }
}

/**
 * `export <diagram> --what open-factory`: the factory folder that the drawing was made from as the drawing says
 * it now: its files by path and size, which of them a changed fact or a new name changes, which folder or file
 * moves with a renamed shape, and what is not written. With --dry-run it writes nothing, so no format and no
 * file goes with it. With --out <folder> the files are written into that folder, read as every export reads a
 * path, and the lines of the writing follow: the folder is written where the command runs, whoever holds the
 * drawing. A link above the folder is the person's own path and is followed: the answer then names the folder
 * that the files stand in, asked of the system once the write has ended.
 *
 * A drawing that keeps no file of a folder, and of which the reading left none out, was not made from one: it
 * goes the road of `drawnByHandListed`.
 */
async function keptFolderListed(ctx: Context, args: Parsed): Promise<Outcome> {
  const out = text(args, 'out')
  const replace = flag(args, 'replace') === true
  if (flag(args, 'dry-run')) {
    for (const option of ['format', 'out']) if (args.values[option] !== undefined) throw new UsageError(KEPT_FOLDER.nothingElse(`--${option}`), 'export')
    if (replace) throw new UsageError(KEPT_FOLDER.replaceAlone, 'export')
  } else {
    if (out === undefined) throw new UsageError(KEPT_FOLDER.dryRunOnly, 'export')
    if (args.values.format !== undefined) throw new UsageError(KEPT_FOLDER.noFormat, 'export')
    if (out.trim() === '') throw new UsageError(KEPT_FOLDER.outIsEmpty, 'export')
    if (out === '-' || out.toLowerCase().endsWith('.zip') || !isPath(out)) throw new UsageError(KEPT_FOLDER.outIsAFolder, 'export')
  }
  const { document, written: asWritten } = await (await openDiagram(args.positionals[0], ctx.globals, ctx.io)).read()
  const folder = folderOfDrawing(document)
  const files = folder.files.map(({ path: at, bytes, program }) => ({ path: at, bytes: bytes.length, ...(program === true ? { program } : {}) }))
  // What the reading of a diagram file left out of the key is said with the rest: the document knows nothing of it.
  const left = asWritten === undefined ? [] : leftOutOfFolder(asWritten())
  const leftOut = leftOutByReason(left)
  const noFactoryFile = !files.some((file) => file.path === FACTORY_FILE)
  const factoryFileLeft = noFactoryFile ? left.find((one) => one.path === FACTORY_FILE) : undefined
  if (out !== undefined && factoryFileLeft !== undefined) throw new CliError(KEPT_FOLDER.factoryFileLeftOut(factoryFileLeft.why), EXIT.refused, { leftOut })
  if (files.length === 0 && left.length === 0) return drawnByHandListed(ctx, document, out, replace)
  if (files.length === 0) throw new CliError(`${KEPT_FOLDER.none(commandName())}${placeTyped(ctx.globals)}`, EXIT.refused)
  // Kept files of which none is factory.yaml, under that very path, are no factory folder: the dry run says so and a write writes nothing.
  const without = noFactoryFile && factoryFileLeft === undefined
  if (out !== undefined && without) throw new CliError(KEPT_FOLDER.refusedWithoutFactoryFile, EXIT.refused, leftOut.length === 0 ? {} : { leftOut })
  const { changed, moved, notWritten, differs } = folder
  const listed = (written: boolean) => ({ factory: folder.name ?? null, files, bytes: files.reduce((sum, file) => sum + file.bytes, 0), written, changed, moved, notWritten, differs, ...(leftOut.length === 0 ? {} : { leftOut }) })
  const now = [KEPT_FOLDER.now(folder), ...KEPT_FOLDER.leftOut(leftOut)].join('\n')
  if (out === undefined) return without ? { json: { ...listed(false), noFactoryFile: true }, text: `${now}\n${KEPT_FOLDER.noFactoryFile}` } : { json: listed(false), text: now }
  return folderWritten(ctx, out, folder.files, { replace, moved }, listed(true), now)
}

/**
 * Writes the files of a factory folder into the folder that --out names and answers what was written, under
 * `now`. `listed`: the answer of --json without the lines of the writing. `afterStop`: the last sentence of a
 * write that ended on the way, where the same command again does not write the rest.
 * @throws CliError where nothing was written (exit 4) or the write ended on the way
 */
function folderWritten(ctx: Context, out: string, files: readonly OpenedFile[], how: Parameters<typeof writeFactoryFolder>[2], listed: object, now: string, afterStop?: string): Outcome {
  const where = path.resolve(ctx.io.cwd, expandHome(out, ctx.io.home))
  const named = folderNamed(out, LONGEST_PATH)
  const answer = writeFactoryFolder(where, files, how)
  const real = behindLinks(where)
  const at = { out: where, ...(real === undefined ? {} : { realOut: real }) }
  if ('refused' in answer) throw new CliError(KEPT_FOLDER.refused(named, answer), EXIT.refused, { ...at, ...answer })
  if ('stopped' in answer) {
    const { error, ...stopped } = answer.stopped
    throw new CliError(KEPT_FOLDER.stopped(named, stopped, error === undefined ? undefined : failureSaid(error), afterStop), stopped.changed === true ? EXIT.refused : EXIT.failed, { ...at, ...stopped })
  }
  const wroteInto = real === undefined ? named : KEPT_FOLDER.through(named, folderNamed(real, LONGEST_PATH))
  return { json: { ...listed, ...at, ...answer }, text: `${now}\n${KEPT_FOLDER.wrote(wroteInto, answer)}` }
}

/** The name on the card of a factory that was drawn by hand: the name of the factory. */
const nameOnTheCard = (document: ArchDocument): string => Object.values(document.nodes).find((node) => kindOf(node) === 'configuration')?.label ?? ''

/**
 * `export <diagram> --what open-factory` for a drawing that was not made from a folder: the files that the
 * shapes of the pack make. A drawing with no such shape is answered as before. One that cannot be written is
 * answered, on standard output with exit 4, how many things stand in the way and a line for each of the
 * first; no folder is made and the disk is not looked at. Else --dry-run says the files, and --out writes
 * them into a folder that is not there or holds nothing: nothing is ever written over, so --replace is
 * refused before the disk is looked at.
 */
function drawnByHandListed(ctx: Context, document: ArchDocument, out: string | undefined, replace: boolean): Outcome {
  const made = folderByHand(document)
  const command = commandName()
  if ('refused' in made && made.refused.kept[0].why === 'holdsNoFactory') throw new CliError(handRefusedSaid(made.refused.kept[0], command), EXIT.refused)
  if (replace) throw new CliError(BY_HAND.noReplace, EXIT.refused)
  if ('refused' in made) return { json: { drawnByHand: true, written: false, ...handRefusedAnswer(made.refused, command) }, text: handRefusedLines(made.refused, command).join('\n'), exit: EXIT.refused }
  const name = nameOnTheCard(document)
  const files = made.files.map(({ path: at, bytes }) => ({ path: at, bytes: bytes.length }))
  const listed = (written: boolean) => ({ factory: name, files, bytes: files.reduce((sum, file) => sum + file.bytes, 0), written, drawnByHand: true, notWritten: made.notWritten })
  const now = handFilesLines(name, files, made.notWritten).join('\n')
  if (out === undefined) return { json: listed(false), text: now }
  return folderWritten(ctx, out, made.files, { newOrEmpty: true }, listed(true), now, BY_HAND.afterStop)
}

/** A picture meant for looking at rather than for print: the size of the stage, not twice it. */
const SCREENSHOT_SIZE = PICTURE_SIZE

/** `--sheet`: one picture of all that is asked for, with the options that say how each diagram is looked at. */
function sheetAsked(ctx: Context, args: Parsed): Promise<Outcome> {
  const options = exportOptions(args, 'screenshot')
  const shapes = names(args, 'shapes')
  const labels = oneOf(text(args, 'labels'), '--labels', LABELS_ASKED)
  const asTyped = (key: string): string => {
    const flagged = optionsInFlags(`"options.${key}"`, 'screenshot')
    return flagged.startsWith('--') ? flagged : `--option ${showBare(key)}`
  }
  return sheetOfMany(ctx, args, { ...options, ...(shapes === undefined ? {} : { shapes }), ...(labels === undefined ? {} : { labelMode: labels }) }, asTyped, (sentence) => optionsInFlags(sentence, 'screenshot', args))
}

const screenshotCommand: Command = {
  name: 'screenshot',
  group: 'Output',
  summary: 'save a picture of a diagram, or of several and every level inside them, to look at',
  usage: `${NAME.command} screenshot <diagram> [<diagram> ...] | --all [--every-level] [--sheet] --out <file.png or folder> [--view 3d|2d] [--camera <name>] [options]`,
  help: `${severalFirst('--sheet')}

Saves a picture of the diagram: shorthand for "${NAME.command} export" with a size made for looking at
(${SCREENSHOT_SIZE.width} x ${SCREENSHOT_SIZE.height}, the same as the MCP tool's). Take one after every round of changes and look at it.

The whole diagram is shown unless you close in. In a picture of a large diagram the labels are too small to
read: look at it one layer at a time (--layer), or close in on some shapes (--shapes). In the 3D view shape
labels are turned to face the camera so that they can be read, whatever the diagram's own setting
(--labels document keeps that; a shape that sets its own label mode keeps it). "${NAME.command} check"
says in words what a picture may be too small to show. Where the words of connectors are too small
to read, the line under "Wrote" says what makes them large enough.

With --scenario the picture is of the stage with that scenario's run on it, its caption among it.
With --movie or --second the picture is ONE FRAME OF A MOVIE'S FILM, as the film's file has it at that
second ("${NAME.command} factory <diagram> --only movies" says each camera mark's second).
${CAPTION_LIMIT}

Rendered by the web app in headless Chromium: needs the app built ("npm run build") and Chromium
("${NAME.command} doctor" gives the line that adds it).

${severalHelp('A .png for each:')}

With --sheet all of them are ONE picture, and --out names its file: a cell for each, with its name and its id
under it. Look at it to see which are empty, crowded or cut off, then take that one by itself. About fifteen
names of shapes are read in a cell; a larger drawing has no room for all of its own. One picture holds ${SHEET_CELLS_AT_MOST}
at the most; the next ${SHEET_CELLS_AT_MOST} go to all-2.png, and a file of that name is replaced too: the line of each picture says
where one was. One that could not be drawn keeps its cell, which says why; the exit code is then that of the
first of them.

Arguments
${DIAGRAM_ARGUMENT}

Options
${SEVERAL_ROWS}
  --sheet                all of them in one picture (a .png). It takes --view, --camera, --theme,
                         --background and --labels beside it, for every cell alike
  -o, --out <file>       where to write it, a .png, .jpg or .webp, replacing a file that is there
                         (default: a new .png with the diagram's name in the current folder)
  --view <3d|2d>         the 3D view (default), or the flat view from above
  --camera <name>        iso (default), top, front, side, clearest (from where the fewest shapes,
                         names and labels are hidden), or a saved view's name or id
${CAMERA_IS_OF_THE_3D_VIEW}
  --width <px>           size in pixels (default ${SCREENSHOT_SIZE.width} x ${SCREENSHOT_SIZE.height})
  --height <px>
  --height auto          the height that fits the drawing at this width, flat and in 3D: a wide drawing
                         gets no empty bands above and below it
  --scale <n>            a multiple of the ${SCREENSHOT_SIZE.width} x ${SCREENSHOT_SIZE.height} stage instead of a size: 2 for print
  --background <colour>  document (default), transparent, or #rrggbb
  --theme <dark|light>   the app's own theme: a picture keeps the colours of the drawing, so it is the same
  --in <sub-diagram>     picture the diagram inside a shape: its id (g1) or its name
${PHASE_ROW}
  --layer <layer>        show this layer alone, filling the picture (a name or id)
${optionRow('--shapes <a,b,…>', `close in on these shapes (ids or labels, separated by commas). ${inFlags(CLOSE_IN_ON_STEP)}`)}
${ONLY_ROW}
${LAYERS_APART_ROW}
${RUN_HELP}
${optionRow('--labels <how>', `3D, how shape names and zone titles are drawn. ${LABELS_WAYS} ${LABELS_NEVER_REACH}`)}
  --option <key=value>   any other export option of docs/api.md, repeatable

${GLOBAL_HELP}
                         (with --json: { out, format, bytes, mime, renderer };
                         ${SEVERAL_JSON})

Examples
  ${NAME.command} screenshot checkout --out checkout.png
  ${NAME.command} screenshot checkout billing --out pictures
  ${NAME.command} screenshot --all --every-level --out pictures
  ${NAME.command} screenshot checkout --every-level --sheet --out all.png
  ${NAME.command} screenshot checkout --in "Inside Orders" --out orders.png
  ${NAME.command} screenshot checkout --out flat.png --view 2d
  ${NAME.command} screenshot checkout --out services.png --view 2d --layer Services
  ${NAME.command} screenshot checkout --out close.png --view 2d --shapes "Orders,Orders DB"
  ${NAME.command} screenshot ./checkout${TECH.drawing.written} --out front.png --camera front
  ${NAME.command} screenshot ticket-line --out step3.png --scenario "Ticket to pull request" --beat 3
  ${NAME.command} screenshot ticket-line --out busy.png --scenario "A busy day" --time 7200 --lens waiting --work slowest
  ${NAME.command} screenshot ticket-line --out film-12s.png --movie "Launch film" --second 12`,
  options: { ...SHARED_OPTIONS, ...SHEET_OPTION, shapes: { type: 'string' }, labels: { type: 'string' } },
  positionals: [1, MOST_NAMED],
  fewerWith: Object.keys(SEVERAL_OPTIONS),
  run: (ctx, args) => {
    if (flag(args, 'sheet')) return sheetAsked(ctx, args)
    const out = text(args, 'out')
    // Several are written into a folder, each as a .png.
    const format = asksForMany(args) || out === undefined || out === '-' ? 'png' : formatFromFile(out)
    if (format !== 'png' && format !== 'jpeg' && format !== 'webp') {
      throw new UsageError(`A screenshot is a .png, .jpg or .webp file; got ${pathInMarks(String(out))}. For other formats use "${commandName()} export".`, 'screenshot')
    }
    const options = exportOptions(args, 'screenshot')
    // One frame of a movie's film: the film is the movie's own, so nothing of the diagram's picture goes with it.
    if (options.movie !== undefined || options.second !== undefined) {
      if (format !== 'png') throw new UsageError(`A picture of a movie's film is a .png file; got ${pathInMarks(String(out))}.`, 'screenshot')
      return filesOrFile(ctx, args, format, out, { ...options, what: 'movie' }, 'screenshot')
    }
    const shapes = names(args, 'shapes')
    if (shapes !== undefined) options.shapes = shapes
    // A picture to read: in 3D the labels face the camera unless asked otherwise. The drawing has not been read: the server answers for a saved view.
    const flat = isFlatView({ mode: options.mode, camera: options.view, views: [] })
    const labels = options.labelMode ?? oneOf(text(args, 'labels'), '--labels', LABELS_ASKED) ?? (flat ? undefined : 'billboard')
    if (labels !== undefined) options.labelMode = labels
    // A size of its own, unless the caller chose one (or a scale, which is a size).
    const sized = options.width === undefined && options.height === undefined && options.scale === undefined ? { ...SCREENSHOT_SIZE, ...options } : options
    return filesOrFile(ctx, args, format, out, sized, 'screenshot')
  },
}

export const outputCommands: Command[] = [exportCommand, screenshotCommand]
