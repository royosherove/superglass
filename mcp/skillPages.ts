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

/** The page that leads through many diagrams, or diagrams inside shapes. */
export const BIG_JOB_PAGE = 'big-job.md'

/**
 * The pages of the agent skill that are resources: the page on extending, the two pages it sends its reader to
 * and the page on a big job, and no other file. The list is closed here: a new row of the table of ways adds no
 * page to it. The names of the pages on extending are read from where the app holds them.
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
