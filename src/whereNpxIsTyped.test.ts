import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isHistory } from '../scripts/public-guard.mjs'
import { NAME } from './name.mjs'

/**
 * The release workflow (.github/workflows/release.yml) publishes the app to npm under the name
 * @inceptionstack/superglass: the package that has the command's name alone is not this app.
 * `npx superglass …` runs this repository's own command only in the repository's
 * folder and in the folders under it: typed in any other folder, npx asks the npm registry for whatever package
 * has that name, and a shell with nobody at it is asked nothing first. So every place of the pages and of the
 * sources that gives the line says in which folder it is typed, or is written by the command's name instead.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const THE_LINE = NAME.npx

/**
 * The words that say the folder. "In that folder" and "in its folder" are not among them: a page says them of
 * a person's own project too.
 */
const FOLDER_WORDS = [`the ${NAME.display} folder`, "this repository's folder", "the repository's folder", `the folder where ${NAME.display} is installed`, 'from inside that folder']

/** The files that give the line with none of those words beside it, each with why that is right there. */
const WRITTEN_FOR_THEIR_PLACE: Record<string, string> = {
  'cli/host/installed.ts': 'the command line prints the line only in the folders where npx finds this app, and another form in every other folder',
  'cli/bin.js': "a comment in the command's own file, about the folder that the file lies in",
  'cli/skillFiles.ts': 'the sentence names the folder by its whole path',
  'src/ui/agent/words.ts': 'the bare line that a button copies: each place that shows it says the folder beside it',
  'docs/ARCHITECTURE.md': 'a page for people who change the code, which says what the command line prints in which folder',
}

const PAGE = /\.md$/
const SOURCE = /^(?:src|server|cli|mcp)\/.*\.[cm]?[jt]sx?$/
const TEST = /\.test\.[cm]?[jt]sx?$/

/** The pages and the sources that are no history and no test, by git's own list. */
function walkedFiles(): string[] {
  const listed = execFileSync('git', ['ls-files', '-z', '--', '*.md', 'src', 'server', 'cli', 'mcp'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return listed.split('\0').filter((file) => (PAGE.test(file) || SOURCE.test(file)) && !TEST.test(file) && !isHistory(file))
}

/**
 * A file's text as a person reads it: a page as it stands, a source file with every form of the name that it
 * takes from the declaration written out, since such a file gives the line and says the folder without their
 * letters.
 */
function asRead(file: string, text: string): string {
  if (PAGE.test(file)) return text
  const forms: Readonly<Record<string, unknown>> = NAME
  return text.replace(/\$?\{NAME\.(\w+)\}|\bNAME\.(\w+)\b/g, (taken: string, laid?: string, bare?: string) => {
    const form = forms[laid ?? bare ?? '']
    return typeof form === 'string' ? form : taken
  })
}

/** Whether a text holds one of those words, however its lines are broken. */
function saysTheFolder(text: string): boolean {
  const said = text.replace(/\s+/g, ' ').toLowerCase()
  return FOLDER_WORDS.some((words) => said.includes(words.toLowerCase()))
}

/** A stretch of a file's lines, both ends among them. */
interface Stretch {
  from: number
  to: number
}

const textOf = (lines: string[], { from, to }: Stretch): string => lines.slice(from, to + 1).join('\n')

/** The lines around a line up to a blank one: in a source file, a statement with its comment or a string. */
function paragraphAt(lines: string[], at: number): Stretch {
  let from = at
  while (from > 0 && lines[from - 1].trim() !== '') from--
  let to = at
  while (to < lines.length - 1 && lines[to + 1].trim() !== '') to++
  return { from, to }
}

/** A page's fenced blocks, each from its opening fence to its closing one. */
function fencedBlocks(lines: string[]): Stretch[] {
  const blocks: Stretch[] = []
  let opened = -1
  lines.forEach((line, at) => {
    if (!/^\s*(?:```|~~~)/.test(line)) return
    if (opened < 0) opened = at
    else {
      blocks.push({ from: opened, to: at })
      opened = -1
    }
  })
  return blocks
}

/** The part of a page that a line stands in: from the nearest heading above it to the line before the next heading. */
function partAt(lines: string[], at: number, blocks: Stretch[]): Stretch {
  const heading = (index: number): boolean => /^#{1,6} /.test(lines[index]) && !blocks.some((block) => block.from <= index && index <= block.to)
  let from = at
  while (from > 0 && !heading(from)) from--
  let to = at
  while (to < lines.length - 1 && !heading(to + 1)) to++
  return { from, to }
}

/** Whether the lines of a block above a place make the folder and go into it: `git clone`, then `cd`. */
function goesIntoTheFolder(lines: string[], block: Stretch, at: number): boolean {
  const above = lines.slice(block.from, at).map((line) => line.trim())
  const cloned = above.findIndex((line) => line.startsWith('git clone '))
  return cloned >= 0 && above.slice(cloned + 1).some((line) => line.startsWith('cd '))
}

/**
 * The places of a file that give the line and say no folder for it. A page says the folder for a place in the
 * same part of the page, the lines under one heading: a part is what a link reaches, and whoever arrives there
 * reads the folder there. A block of commands that clones the repository and goes into it says the folder by
 * itself. A source file says it in the lines around the place, up to a blank line.
 */
function placesWithoutFolder(file: string, text: string): number[] {
  const lines = asRead(file, text).split('\n')
  const blocks = PAGE.test(file) ? fencedBlocks(lines) : []
  return lines.flatMap((line, at) => {
    if (!line.includes(THE_LINE)) return []
    const block = blocks.find(({ from, to }) => from <= at && at <= to)
    if (block && goesIntoTheFolder(lines, block, at)) return []
    const around = PAGE.test(file) ? partAt(lines, at, blocks) : paragraphAt(lines, at)
    return saysTheFolder(textOf(lines, around)) ? [] : [at + 1]
  })
}

describe.skipIf(!existsSync(join(ROOT, '.git')))('the line `npx superglass`, in every page and every source file that is no test', () => {
  const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8')
  const walked = walkedFiles().filter((file) => existsSync(join(ROOT, file)))
  const giving = walked.filter((file) => asRead(file, read(file)).includes(THE_LINE))
  const without = new Map(giving.map((file) => [file, placesWithoutFolder(file, read(file))] as const))

  it('is found by the walk: reading nothing is no pass', () => {
    expect(giving).toEqual(expect.arrayContaining(['README.md', 'docs/running.md', 'docs/api.md', 'cli/host/installed.ts', 'src/ui/agent/words.ts']))
  })

  it('says in which folder it is typed, in the same part of a page or in the lines around it in a source file', () => {
    const unsaid = giving.filter((file) => !(file in WRITTEN_FOR_THEIR_PLACE)).flatMap((file) => (without.get(file) ?? []).map((line) => `${file}:${line}`))
    expect(unsaid).toEqual([])
  })

  it('is shown as the bare line that a button copies only by a file that says the folder beside it', () => {
    const showing = walked.filter((file) => SOURCE.test(file) && file !== 'src/ui/agent/words.ts' && read(file).includes('SERVE_COMMAND'))
    expect(showing).toEqual(expect.arrayContaining(['src/ui/agent/States.tsx', 'src/ui/connect/ConnectDialog.tsx']))
    expect(showing.filter((file) => !/\bIN_THE_FOLDER\b/.test(read(file)))).toEqual([])
  })

  it('is excused only in a file that still gives it with no word of the folder: a name that excuses nothing is taken off the list', () => {
    const excusingNothing = Object.keys(WRITTEN_FOR_THEIR_PLACE).filter((file) => (without.get(file) ?? []).length === 0)
    expect(excusingNothing).toEqual([])
  })
})

/**
 * npm sets the executable bit of a "bin" file the first time it runs the command from a clone. Git tracks that
 * bit, so a "bin" file that git tracks as a plain file shows as changed from then on.
 */
describe.skipIf(!existsSync(join(ROOT, '.git')))('every file that package.json names under "bin"', () => {
  it('is tracked by git as a program (mode 100755)', () => {
    const { bin } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { bin: Record<string, string> }
    const programs = [...new Set(Object.values(bin))]
    const mode = (file: string): string => execFileSync('git', ['ls-files', '-s', '--', file], { cwd: ROOT, encoding: 'utf8' }).slice(0, 6)
    expect(programs).not.toEqual([])
    expect(programs.map((file) => `${mode(file)} ${file}`)).toEqual(programs.map((file) => `100755 ${file}`))
  })
})

describe('how a place is held to say its folder', () => {
  const page = (...lines: string[]): number[] => placesWithoutFolder('page.md', lines.join('\n'))

  it('takes a word of the folder anywhere under the same heading, and none from under another heading', () => {
    expect(page('## One', 'Type it in the Superglass folder.', '', '`npx superglass start`', '', '## Two', '`npx superglass stop`')).toEqual([7])
  })

  it('takes the words where a line break parts them', () => {
    expect(page('## One', 'Run it as `npx superglass …` from inside', 'that folder.')).toEqual([])
  })

  it('takes "in that folder" for no word of the folder: it is said of any folder', () => {
    expect(page('## One', 'Run `npx superglass start --dir ./diagrams` in that folder.')).toEqual([2])
  })

  it('takes a block that clones the repository and goes into it, and not a block that goes into another folder', () => {
    expect(page('```bash', 'git clone https://example.com/drawings.git', 'cd drawings', 'npx superglass start', '```')).toEqual([])
    expect(page('```bash', 'cd my-project', 'npx superglass start', '```')).toEqual([3])
  })

  it('reads a `#` inside a block of commands as a comment, not as a heading', () => {
    expect(page('## One', 'In the repository\'s folder:', '', '```bash', '# start it', 'npx superglass start', '```')).toEqual([])
  })

  it('in a source file takes the lines around the place up to a blank line, and no line beyond it', () => {
    const source = ["const WHERE = 'in the folder where Superglass is installed'", "const START = `npx superglass start, ${WHERE}`", '', "const BARE = 'npx superglass start'"]
    expect(placesWithoutFolder('src/words.ts', source.join('\n'))).toEqual([4])
  })

  it('reads a form of the declared name as the words that it stands for in a source file, and as it stands in a page', () => {
    const source = ['const WHERE = `in the folder where ${NAME.display} is installed`', 'const START = `${NAME.npx} start, ${WHERE}`', '', 'const BARE = `${NAME.npx} start`', '', 'const LINE = NAME.npx']
    expect(placesWithoutFolder('src/words.ts', source.join('\n'))).toEqual([4, 6])
    expect(placesWithoutFolder('page.md', ['## One', 'A page keeps its letters: `${NAME.npx} start`.'].join('\n'))).toEqual([])
  })
})
