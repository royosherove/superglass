import path from 'node:path'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { skillDir } from '../cli/paths'
import { plainFile } from '../cli/skillFiles'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { EXAMPLES_PAGE } from '../src/extend/exampleTable'
import { PACK_WAY, ways } from '../src/extend/ways'
import { NAME } from '../src/name.mjs'

/** A page of the agent skill that an agent reads as a resource. */
export interface SkillPage {
  /** The name of its file in the folder of the skill, which is the name of the resource too. */
  file: string
  title: string
  /** When to read it. */
  description: string
}

/** The kind of a page. */
const MARKDOWN = 'text/markdown'

/** Whose the commands of a page are, said in the list to a reader that has tools alone. */
const FOR_THE_PERSON = 'With tools alone, the commands in it are for the person to type.'

/** What a reader that has tools alone does with a page of the reference, said in the list. */
const WITH_TOOLS = 'With tools alone, send its operations with apply_ops; mcp-tools.md lists the tools.'

/** The page that says which page of the reference has what. */
export const REFERENCE_PAGE = 'reference.md'

/** The pages of the reference in the order of its index: the file, a title, and what the index says it is for. */
export const REFERENCE_PARTS: ReadonlyArray<readonly [file: string, title: string, about: string]> = [
  ['run-and-commands.md', 'Commands', 'Start the app, where a command works, every command with its options, exit codes, `--json`, and several agents on one diagram.'],
  ['mcp-tools.md', 'Tools', 'Every MCP tool with its arguments and what it answers, and the agent chat of the app.'],
  ['shape-operations.md', 'Operations on shapes and layers', 'How a list of operations is written (the rules of every batch), then every field of a shape and of a layer.'],
  ['connector-operations.md', 'Operations on connectors', 'Connectors and their routes, Sankey diagrams and `layout`: every field, how a line looks and moves, and the measures for placing by hand.'],
  ['change-and-look.md', 'Change many shapes, and the look', 'Change many shapes by one rule, the settings of the drawing, your own colours, font and logo, a dark look, another notation, a legend.'],
  ['large-diagrams.md', 'Large diagrams', 'What a large diagram needs, by command, tool and operation; what `layout` and `check` answer; diagrams inside shapes and copies of a diagram.'],
  ['shape-catalogue.md', 'Shapes to draw with', 'The sizes of the kinds, the ids of the concepts and of AWS\'s services, and a shape of your own that stands in 3D (`parts`).'],
  ['read-an-outline.md', 'Read an outline', 'What each line of `outline` and `get_diagram` says, and the field to send to change it.'],
  ['show-the-view.md', 'Show the view', 'Show something to the person without changing the diagram: select, zoom, layers, a presentation, a saved view.'],
  ['phases-and-movies.md', 'Phases, stories and movies', 'Phases, scenarios, stories, movies and decisions: what each is and what makes it.'],
  ['factories.md', 'Factories that run', 'A diagram as a factory that runs: its rules, commands and fields, many runs at once, a recorded run.'],
  ['run-a-factory.md', 'A factory, worked through', 'One worked example from the drawing to the verdict, what is left to fix, and a story inside a shape.'],
  ['factory-definition.md', 'What a factory needs', 'What each place of a software factory needs, with no product chosen, drawn and saved as a file.'],
  ['export-options.md', 'Exports', 'Every format and option of an export, pictures for slides, and videos.'],
]

/** The page that leads through many diagrams, or diagrams inside shapes. */
export const BIG_JOB_PAGE = 'big-job.md'

/** The page on a diagram that a person has open, and the page on a live diagram in a web page. */
export const CONNECT_PAGE = 'connect.md'
export const EMBED_PAGE = 'embed.md'

/**
 * The pages of the agent skill that are resources: the page on extending, the two pages it sends its reader to,
 * the page on a big job, the pages on a diagram that a person has open and on one in a web page, and the reference
 * with its pages, and no other file. The list is closed here: a new row of
 * the table of ways adds no page to it. The names of the pages on extending are read from where the app holds them.
 */
export function skillPages(): readonly SkillPage[] {
  registerBuiltInKinds()
  const steps = ways()
    .filter((way) => way.id !== PACK_WAY.id)
    .slice(0, 1)
  return [
    {
      file: PACK_WAY.page.file,
      title: `Extend ${NAME.display}`,
      description: `What a person can add to ${NAME.display} of their own, who makes each thing, and the steps of a pack. Read it first when the person asks for something the app itself should have. ${FOR_THE_PERSON}`,
    },
    ...steps.map((way) => ({
      file: way.page.file,
      title: 'Make an extension',
      description: `The steps of an extension, from its contract to the offer that the person accepts. Read it before you make one. ${FOR_THE_PERSON}`,
    })),
    {
      file: EXAMPLES_PAGE,
      title: 'Examples of what can be added',
      description: `One row for each example that comes with ${NAME.display}, with where its files are. Read it when you want something to start from. ${FOR_THE_PERSON}`,
    },
    {
      file: BIG_JOB_PAGE,
      title: 'Many diagrams: one recipe',
      description: 'The steps of a job of several diagrams, or of diagrams inside shapes, with a batch of operations to start from. Read it before you make the first of them. With tools alone, send its batches with create_diagram and apply_ops.',
    },
    {
      file: CONNECT_PAGE,
      title: 'A diagram that a person has open',
      description: 'How to work in the diagram that a person is looking at, and how to show them something. Read it when they have the app open. With tools alone, get_view says whether anybody has the diagram open.',
    },
    {
      file: EMBED_PAGE,
      title: 'A live diagram in a web page',
      description: 'How a diagram shows live in a web page of the person, and what to tell them of the block. Read it before you make one. With tools alone, embed_diagram gives the block or writes the page.',
    },
    {
      file: REFERENCE_PAGE,
      title: 'Reference: which page to open',
      description: `Which page has each operation, command, tool and option. Read it first when you look for one of them. ${WITH_TOOLS}`,
    },
    ...REFERENCE_PARTS.map(([file, title, about]) => ({ file, title, description: `${about} ${WITH_TOOLS}` })),
  ]
}

/** The address of a page under a scheme, such as `superglass://`. */
export const skillPageAddress = (scheme: string, file: string): string => `${scheme}skill/${file}`

/** What reading a page says where this copy does not have it as a plain file. */
export const notInThisCopy = (file: string): string => `${file} is not in this copy of ${NAME.display}.`

/** A page as its file says it, to the letter. A link, a folder, a larger file or nothing in its place is not opened. */
async function skillPageText(file: string, dir: string = skillDir()): Promise<string> {
  const bytes = await plainFile(path.join(dir, file))
  if (bytes === undefined) throw new Error(notInThisCopy(file))
  return bytes.toString('utf8')
}

/**
 * Registers each page at a fixed address of its own. No part of an address becomes a path: what is read is a
 * name of the list in the skill folder of this installation. Reading a page asks no server of the app.
 */
export function registerSkillPages(server: McpServer, scheme: string, dir?: string): void {
  for (const { file, title, description } of skillPages()) {
    server.registerResource(file, skillPageAddress(scheme, file), { title, description, mimeType: MARKDOWN }, async (uri) => ({
      contents: [{ uri: uri.href, mimeType: MARKDOWN, text: await skillPageText(file, dir) }],
    }))
  }
}
