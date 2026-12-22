import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { bytes as sizeOf, plural } from '../cli/format'
import { isPath, pathSaid } from '../cli/pathSaid'
import { show, showId } from '../src/api/fields'
import { summarize } from '../src/api/outline'
import { BLOCK_CONTRACT, VIEWER_ADDRESS, VIEWER_IS_PUBLISHED } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_BOUND } from '../src/embed/block/blockForm'
import { blockPage } from '../src/embed/block/blockPage'
import { BLOCK_OPTIONS } from '../src/embed/block/blockOptions'
import type { BlockOption, BlockOptions } from '../src/embed/block/blockOptions'
import { BLOCK_SAID, embedSaid, notYetSaid } from '../src/embed/block/blockSaid'
import { asciiWhole } from '../src/embed/build/stageText'
import { keptListed } from '../src/model/factoryFolder'
import type { ArchDocument } from '../src/model/types'
import { parseDocument } from '../src/model/validate'
import type { DocumentError } from '../src/model/validate'
import type { Connection } from './backend'
import type { ViewToolsGiven } from './viewTools'

/**
 * embed_diagram: the block of HTML that shows a diagram live in a page of a person's own, for an agent that
 * writes such a page. It reads the diagram from the app's server, makes the block by the one maker and says of
 * it what the Export window says (src/embed/block/blockSaid.ts). It changes no diagram. A block that is longer
 * than an answer holds is written to a file, as the page that the Export window saves and where export_diagram
 * writes its files; nothing else is written.
 * `createMcpServer` (mcp/server.ts) registers it where it stands in the list of tools.
 */

/**
 * What the tool is handed of the server: three things that the other tools use as well, the most letters of a
 * text that an answer hands back, and the way in which export_diagram writes a file that was given no path.
 */
export interface EmbedToolGiven extends Pick<ViewToolsGiven, 'onDiagram' | 'say' | 'diagramId'> {
  mostLetters: number
  /** Writes a file of this name where export_diagram writes its files, by its rules, and returns the path. */
  written: (connection: Connection, filename: string, bytes: Uint8Array) => Promise<string>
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
 * as it is typed unless a caller hands in another.
 */
export function registerEmbedTool(server: McpServer, given: EmbedToolGiven, published: boolean = VIEWER_IS_PUBLISHED): void {
  const { onDiagram, say, diagramId, mostLetters, written } = given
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
        `A block of more than ${letters(mostLetters)} is not in the answer: it is written to a file, a whole web page with the block in it, in the "exports" folder of the workspace (exports/<diagram id>-embed.html; a file of that name is replaced), and the answer says its path and at which lines of the file the block stands. A shorter block writes no file. ` +
        `The block of a drawing that keeps the files of a factory folder is not handed out and no file is written: the Export window of the app copies it (${BLOCK_SAID.row}, ${BLOCK_SAID.copyBlock}).`,
      inputSchema: z.strictObject({
        id: diagramId,
        ...Object.fromEntries(BLOCK_OPTIONS.map((option) => [option.name, plainValue.optional().describe(optionSaid(option))])),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, ...sent }) => {
      // Asked before the server is: a value that no block takes is said, never passed over.
      const options = optionsSent(sent)
      return onDiagram(id, async (client, name, connection) => {
        const document = drawingTaken(name, (await client.get(name)).document)
        const said = embedSaid(document, options)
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
          ...(said.picturesOutside > 0 ? { picturesOutside: said.picturesOutside } : {}),
          ...(said.modelsOutside > 0 ? { modelsOutside: said.modelsOutside } : {}),
          ...(said.pastViewer ? { pastViewer: true } : {}),
          ...(kept > 0 ? { keptFiles: kept } : {}),
        }
        const [long, drawn] = [letters(said.block.length), plural(shapes, 'shape')]
        const holds = [...said.lines, ...(said.pastViewer ? [BLOCK_SAID.pastViewer] : []), ...(notYet === undefined ? [] : [notYet])]
        const about = (first: string): string => [first, ...holds].join('\n')
        // What a kept file says is the words of somebody else, and a block holds it: such a block is the person's to copy.
        if (kept > 0) return say(about(`${showId(name)} keeps ${plural(kept, 'file')} of a factory folder. Its block (${long}, ${drawn}) holds what they say, so it is not handed to an agent. ${COPIED_IN_THE_APP}`), JSON.stringify(facts))
        if (said.block.length > mostLetters) {
          const page = blockPage(said.name, said.block)
          const bytes = Buffer.from(page, 'utf8')
          const file = await written(connection, `${name}-embed.html`, bytes)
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
