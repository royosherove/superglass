import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { MOST_OF_MANY, NAMED_ON_THE_PAGE, notesOn, WHOLE } from '../cli/commands/embedSeveral'
import type { Laid } from '../cli/commands/embedSeveral'
import { laidThenPage, lookedBeside, thisCopy } from '../cli/commands/viewerBesidePage'
import type { AppCopy } from '../cli/commands/viewerBesidePage'
import { bytes as sizeOf, plural } from '../cli/format'
import { linesToLookAt } from '../cli/many'
import { isPath, pathSaid } from '../cli/pathSaid'
import { idToCopy, show, showBare, showId, showSome } from '../src/api/fields'
import { summarize } from '../src/api/outline'
import { NOTICES_FILE, SCRIPT_LINE_BESIDE } from '../src/embed/block/besideNames'
import { BLOCK_CONTRACT, VIEWER_ADDRESS, VIEWER_FILE, VIEWER_IS_PUBLISHED } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_BOUND } from '../src/embed/block/blockForm'
import { blockPage } from '../src/embed/block/blockPage'
import { BLOCK_OPTIONS } from '../src/embed/block/blockOptions'
import type { BlockOption, BlockOptions } from '../src/embed/block/blockOptions'
import { brandFilesOf } from '../src/look/brandFiles'
import { BLOCK_SAID, embedSaid, notYetSaid } from '../src/embed/block/blockSaid'
import { SCRIPT_LINE } from '../src/embed/block/makeBlock'
import { pageOfMany, TITLE_OF_MANY } from '../src/embed/block/pageOfMany'
import { asciiWhole } from '../src/embed/build/stageText'
import { keptListed } from '../src/model/factoryFolder'
import type { ArchDocument } from '../src/model/types'
import { parseDocument } from '../src/model/validate'
import type { DocumentError } from '../src/model/validate'
import type { Connection } from './backend'
import { answerOf, idsAsked, notTriedSaid, oneOf, severalAsked, severally } from './many'
import type { Ids, OverSeveral } from './many'
import type { ViewToolsGiven } from './viewTools'

/**
 * embed_diagram: the block of HTML that shows a diagram live in a page of a person's own, for an agent that
 * writes such a page. It reads the diagram from the app's server, makes the block by the one maker and says of
 * it what the Export window says (src/embed/block/blockSaid.ts). It changes no diagram. A block that is longer
 * than an answer holds is written to a file, as the page that the Export window saves and where export_diagram
 * writes its files. So is the page of several diagrams, and one that opens with no internet, whose viewer is
 * written beside it; nothing else is written.
 * `createMcpServer` (mcp/server.ts) registers it where it stands in the list of tools.
 */

/**
 * What the tool is handed of the server: three things that the other tools use as well, the most letters of a
 * text that an answer hands back, and the way in which export_diagram writes a file that was given no path.
 */
export interface EmbedToolGiven extends Pick<ViewToolsGiven, 'onDiagram' | 'say' | 'diagramId'> {
  mostLetters: number
  /** Writes a file of this name where export_diagram writes its files, by its rules, and returns the path. `make` is told where the file will stand. */
  written: (connection: Connection, filename: string, make: (at: string) => Promise<Uint8Array>) => Promise<string>
  /** Runs `action` on several diagrams. `stop`: the caller has gone. */
  onSeveral: <T>(ids: Ids, stop: AbortSignal, action: (over: OverSeveral, connection: Connection) => Promise<T>) => Promise<T>
}

/** The page of several diagrams, in the folder of the exports. */
const PAGE_OF_SEVERAL = 'gallery.html'

/** Said where a block holds the files of a factory folder: what a kept file says is the words of somebody else. */
const keepsFiles = (kept: number): string => `keeps ${plural(kept, 'file')} of a factory folder`

/** What a page that is written is asked to be. */
interface PageAsked {
  options: BlockOptions
  /** The viewer stands beside the page, so that it opens with no internet. */
  offline: boolean
  title: string | undefined
  /** One diagram was asked for by its `id`: the page is that of its block, under its name. */
  alone: boolean
  notYet: string | undefined
  app: () => AppCopy
}

/** Reads the diagrams and writes ONE page with each of them live. Answers where it stands, never the page. */
async function pageOfThem(over: OverSeveral, connection: Connection, asked: PageAsked, written: EmbedToolGiven['written']): Promise<{ text: string; file: string }> {
  const { options, offline, title, alone, notYet, app } = asked
  const laid: Laid[] = []
  const fonts: Array<{ label: string; said: string }> = []
  let length = 0
  const { done, refused, notTried, forAll } = await severally(over, async (id) => {
    const document = drawingTaken(id, (await over.client.get(id)).document)
    const kept = keptListed(document).length
    if (kept > 0) throw new Error(`it ${keepsFiles(kept)}, and a page would hold what they say. ${COPIED_IN_THE_APP}`)
    const said = embedSaid(document, options, await brandFilesOf(document, (hash) => over.client.font(hash)))
    const label = idToCopy(id)
    if ('refused' in said) {
      laid.push({ label, name: document.name })
      throw new Error(said.refused)
    }
    if (said.font !== undefined) fonts.push({ label, said: said.font })
    length += said.div.length
    // Past the bound there is no page, so no element is kept any more.
    if (length > MOST_OF_MANY) for (const one of laid) one.element = ''
    laid.push({ label, name: said.name, element: length > MOST_OF_MANY ? '' : said.div, pastViewer: said.pastViewer, outside: said.picturesOutside + said.modelsOutside })
  })
  const notOnIt = linesToLookAt(refused.map(({ label, said }) => ({ label, said: `not on the page: ${said}` })))
  // The page that stands holds more than what was read until here.
  if (over.stop?.aborted === true || forAll) throw new Error([`Not every diagram was read, so nothing was written.${notTriedSaid(notTried)}`, ...notOnIt].join('\n'))
  const of = done.length + refused.length
  if (done.length === 0) return { text: answerOf(`None of ${plural(of, 'diagram')} can be shown, so nothing was written.${notTriedSaid(notTried)}`, 0, notOnIt), file: '' }
  if (length > MOST_OF_MANY) throw new Error(`The page would be ${sizeOf(length)}, and it holds ${sizeOf(MOST_OF_MANY)} at the most, so nothing was written. Name fewer diagrams.`)
  const shown = laid.filter(({ element }) => element !== undefined)
  const script = offline ? SCRIPT_LINE_BESIDE : SCRIPT_LINE
  const page = Buffer.from(alone ? blockPage(shown[0].name, `${shown[0].element}\n${script}`) : pageOfMany(title ?? TITLE_OF_MANY, laid, script), 'utf8')
  const file = await written(connection, alone ? `${done[0].id}-embed.html` : PAGE_OF_SEVERAL, async (at) => {
    // The viewer first: a page that stands has what it loads.
    if (offline) await viewerBeside(at, app()).catch(inFieldsOfTheTool)
    return page
  })
  const head = `Wrote ${pathSaid(file)} (${sizeOf(page.byteLength)}): ${shown.length === of ? plural(of, 'diagram') : `${shown.length} of ${plural(of, 'diagram')}`}, live: ${showSome(shown.map(({ label }) => label), showBare, NAMED_ON_THE_PAGE)}.${notTriedSaid(notTried)}`
  return {
    text: answerOf(head, done.length, [
      offline ? `It opens from the file with no internet: keep ${VIEWER_FILE} and ${NOTICES_FILE} beside it, one of each for every page of that folder.` : 'It needs the internet when it opens: it loads the viewer. With "offline": true the viewer stands beside it.',
      WHOLE,
      ...notesOn(shown),
      ...linesToLookAt(fonts),
      ...(offline || notYet === undefined ? [] : [notYet]),
      ...notOnIt,
      ...(isPath(file) ? [] : [PATH_IS_IN_THE_FACTS.trim()]),
    ]),
    file,
  }
}

/** Lays the viewer and its licences where a page will stand, by the writer of the command: what stands there already is never written over. */
async function viewerBeside(at: string, app: AppCopy): Promise<void> {
  await laidThenPage(at, await lookedBeside(at, app), async () => undefined)
}

/** The command's writer names its options as they are typed: here "offline" is a field, and the page takes no name. */
function inFieldsOfTheTool(error: unknown): never {
  throw error instanceof Error ? new Error(error.message.replace(/(: |, or )give --out [^.]*/g, '').replaceAll('--offline', '"offline"'), { cause: error }) : error
}

/** What an option may be sent as: any plain value. Whether it is one that the option takes is asked of its row of the table. */
const plainValue = z.union([z.string(), z.number(), z.boolean()])

const optionSaid = ({ says, takes, default: leftOut }: BlockOption): string => `${says} Takes ${takes}. Left out: ${leftOut}.`

/**
 * The options of the block that were sent, each as its row of the table takes it.
 * @throws Error where a value is one that its row does not take: in one sentence, with the value cut short
 */
function optionsSent(sent: Record<string, unknown>): BlockOptions {
  const set: Record<string, unknown> = {}
  for (const option of BLOCK_OPTIONS) {
    const value = sent[option.name]
    if (value === undefined) continue
    if (!option.holds(value)) throw new Error(`"${option.name}" takes ${option.takes}; got ${show(value)}.`)
    set[option.name] = value
  }
  return set
}

/**
 * The drawing that the server answered, as the validator takes it: the server may be of another build, and
 * nothing reaches a page that the validator leaves out.
 * @throws Error where what was answered is no drawing
 */
function drawingTaken(id: string, answered: unknown): ArchDocument {
  const refused = (why: string): Error => new Error(`What the server answered for ${showId(id)} cannot be opened as a diagram. ${why}`)
  // A text is not handed to the validator: it would be read as JSON, and the refusal of a text that is none repeats its beginning.
  if (typeof answered !== 'object' || answered === null) throw refused('It is not a diagram.')
  try {
    return parseDocument(answered).doc
  } catch (error) {
    // The validator's promise: what it throws is a refusal that can be shown.
    throw refused((error as DocumentError).message)
  }
}

const letters = (count: number): string => `${count.toLocaleString('en-US')} letters`

/** The lines of a page of `blockPage` at which a block stands, the first line being 1: the element, then the script line. */
function linesOfBlock(page: string, div: string): [number, number] {
  const element = page.split('\n').indexOf(div) + 1
  return [element, element + 1]
}

/** Where a person gets a block that is not handed out here. */
const COPIED_IN_THE_APP = `The Export window of the app copies it: ${BLOCK_SAID.row}, ${BLOCK_SAID.copyBlock}.`

/** Said after the path of a written file that the sentence cannot say whole. */
const PATH_IS_IN_THE_FACTS = ' Its path is not said whole here: the facts below name the file.'

/**
 * Registers embed_diagram. While the viewer is not published its answer says so in one more line of what is to
 * know of the block; the block and a file that is written are the same in both states. `published` is the fact
 * as it is typed unless a caller hands in another. `app`: the copy of the app whose viewer goes beside a page.
 */
export function registerEmbedTool(server: McpServer, given: EmbedToolGiven, published: boolean = VIEWER_IS_PUBLISHED, app: () => AppCopy = thisCopy): void {
  const { onDiagram, onSeveral, say, diagramId, mostLetters, written } = given
  const notYet = notYetSaid(published)

  server.registerTool(
    'embed_diagram',
    {
      title: 'Embed in a web page',
      description:
        'Get the block of HTML that shows a diagram live in a web page (a report, a page of documentation): two lines, the element that holds the diagram and the script line that loads the viewer. Write the block into the page as it comes. ' +
        'The answer is what to know of the block, then the block alone, then its facts as one JSON object (the address of the viewer, the length, the count of shapes, the options that are set). ' +
        `${BLOCK_SAID.holds} ${BLOCK_SAID.loads} ` +
        'The diagram is not changed. ' +
        `With "ids", or with "offline", the answer is no block but the path of ONE web page with every one of them live, written into the "exports" folder (${PAGE_OF_SEVERAL} for "ids"; a file of that name is replaced). ` +
        `A block of more than ${letters(mostLetters)} is not in the answer: it is written to a file, a whole web page with the block in it, in the "exports" folder of the workspace (exports/<diagram id>-embed.html; a file of that name is replaced), and the answer says its path and at which lines of the file the block stands. A shorter block writes no file. ` +
        `The block of a drawing that keeps the files of a factory folder is not handed out and no file is written: the Export window of the app copies it (${BLOCK_SAID.row}, ${BLOCK_SAID.copyBlock}).`,
      inputSchema: z.strictObject({
        id: diagramId.optional(),
        ids: idsAsked,
        offline: z.boolean().optional().describe('true: the page opens from the file with no internet, with the viewer (about 9 MB) written beside it.'),
        title: z.string().min(1).max(200).optional().describe(`With "ids": the title of the page. Left out: ${TITLE_OF_MANY}.`),
        ...Object.fromEntries(BLOCK_OPTIONS.map((option) => [option.name, plainValue.optional().describe(optionSaid(option))])),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, ids, offline, title, ...sent }, { signal }) => {
      const several = severalAsked({ id, ids })
      // Asked before the server is: a value that no block takes is said, never passed over.
      const options = optionsSent(sent)
      if (several === undefined && title !== undefined) throw new Error('"title" is of a page of several diagrams: give "ids" with it, or leave it out.')
      if (several !== undefined || offline === true) {
        return onSeveral(several ?? [oneOf(id)], signal, async (over, connection) => {
          const { text, file } = await pageOfThem(over, connection, { options, offline: offline === true, title, alone: several === undefined, notYet, app }, written)
          return isPath(file) ? say(text) : say(text, asciiWhole(JSON.stringify({ file })))
        })
      }
      return onDiagram(oneOf(id), async (client, name, connection) => {
        const document = drawingTaken(name, (await client.get(name)).document)
        const said = embedSaid(document, options, await brandFilesOf(document, (hash) => client.font(hash)))
        if ('refused' in said) throw new Error(said.refused)
        const kept = keptListed(document).length
        const shapes = summarize(document).totalShapes
        const facts = {
          contract: BLOCK_CONTRACT,
          script: VIEWER_ADDRESS,
          head: said.scriptLine,
          bytes: said.length,
          most: BLOCK_BOUND,
          shapes,
          options,
          ...(said.note === undefined ? {} : { note: said.note }),
          ...(said.font === undefined ? {} : { font: said.font }),
          ...(said.picturesOutside > 0 ? { picturesOutside: said.picturesOutside } : {}),
          ...(said.modelsOutside > 0 ? { modelsOutside: said.modelsOutside } : {}),
          ...(said.pastViewer ? { pastViewer: true } : {}),
          ...(kept > 0 ? { keptFiles: kept } : {}),
        }
        const [long, drawn] = [letters(said.block.length), plural(shapes, 'shape')]
        const holds = [...said.lines, ...(said.pastViewer ? [BLOCK_SAID.pastViewer] : []), ...(notYet === undefined ? [] : [notYet])]
        const about = (first: string): string => [first, ...holds].join('\n')
        // What a kept file says is the words of somebody else, and a block holds it: such a block is the person's to copy.
        if (kept > 0) return say(about(`${showId(name)} ${keepsFiles(kept)}. Its block (${long}, ${drawn}) holds what they say, so it is not handed to an agent. ${COPIED_IN_THE_APP}`), JSON.stringify(facts))
        if (said.block.length > mostLetters) {
          const page = blockPage(said.name, said.block)
          const bytes = Buffer.from(page, 'utf8')
          const file = await written(connection, `${name}-embed.html`, async () => bytes)
          const [first, last] = linesOfBlock(page, said.div)
          return say(
            about(
              `The block that shows ${showId(name)} in a web page has ${long} (${drawn}), and an answer here holds a block of ${letters(mostLetters)} at the most, so it is in a file. ` +
                `Wrote ${pathSaid(file)} (html, ${sizeOf(bytes.byteLength)}): a whole web page with the block as its lines ${first} and ${last}. Open it in a browser to see the diagram, or copy those two lines into another page.${isPath(file) ? '' : PATH_IS_IN_THE_FACTS}`,
            ),
            // The path ends in the name of a file as it lies in the folder: here every letter past ASCII is written by its number, and read back it is the same path.
            asciiWhole(JSON.stringify({ ...facts, file, blockLines: [first, last] })),
          )
        }
        return say(about(`The block that shows ${showId(name)} in a web page: ${long}, ${drawn}. Its first line is the element (one for each diagram), its second the script line (once a page).`), said.block, JSON.stringify(facts))
      })
    },
  )
}
