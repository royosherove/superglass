import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * A release writes docs/changelog.md anew: it gathers the rows, words them again and moves them under the heading
 * of its version. So no test holds what that page says: not a sentence, not a pattern, not a count, not a heading
 * and not the place of a row. A test holds the code, the help of a command or another page.
 *
 * Held by the sources: a file of the app, the server, the command line, the MCP process, the scripts or the
 * browser cases that names the page is red, but a file of the list below, which says why it holds nothing that
 * the page says. A helper that named the page for a test is such a file too, so every source is read and not the
 * tests alone. A test that walks every page for what no page may say names no page, and is green on any
 * changelog that is written in plain words.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SOURCE = /^(?:src|server|cli|mcp|scripts|e2e)\/.*\.[cm]?[jt]sx?$/
/** The page's file name, in any letters, as a path or a pattern writes it, or the word alone between quotation marks as a part of a path. */
const NAMES_THE_PAGE = /changelog\\?\.md|['"`]changelog['"`]/i

const RULE = 'No test holds what docs/changelog.md says, because a release writes that page anew: hold the code, the help of a command or another page. A file that names the page and holds nothing that it says goes into the list of src/changelogNotHeld.test.ts with its reason.'

/** The files that name the page, each with why none of them holds what it says. */
const NAMED: Record<string, string> = {
  'cli/newFromOpenFactory.test.ts': 'reads the rows that name one command under every heading, for words that no page may say of it; it holds no sentence',
  'scripts/name-guard.mjs': 'the guard of the name: it lets an earlier spelling stand in this page, and holds the name there as in every page',
  'scripts/name-write.mjs': 'the command that changes the name: it leaves the earlier spellings of this page and counts them',
  'scripts/public-guard.mjs': 'the guard of what is published: a comment says that this page is no file of the history',
  'src/changelogNotHeld.test.ts': 'this row: it reads the sources and never the page',
  'src/nameGuard.test.ts': 'hands the guard of the name lines that it makes up under the path of this page, and counts the places of the code apart from it',
  'src/nameWrite.test.ts': 'plants a changelog that it makes up in a folder of its own',
  'src/pagesSayBoth.test.ts': 'names the page to leave it out of what it reads',
  'src/publicGuard.test.ts': 'hands the guard of what is published sentences that it makes up, which name or link the page',
  'src/publicRepository.test.ts': 'holds that package.json ships the file; it does not read it',
  'src/ui/update/words.test.ts': 'holds the address that the card of a newer version links to; it does not read the page',
  'src/ui/update/words.ts': 'writes the address of the page in the release that is out, from the version alone',
  'src/wordLoop.test.ts': 'lets the page say a word that no other page may say of a connector, and lets it leave the word',
}

/** The sources, each with its text: by git's own list, with the files that git does not hold yet and does not leave out. */
function sources(): [file: string, text: string][] {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'src', 'server', 'cli', 'mcp', 'scripts', 'e2e'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const files = listed.split('\0').filter((file) => SOURCE.test(file) && existsSync(join(ROOT, file)))
  return files.sort().map((file) => [file, readFileSync(join(ROOT, file), 'utf8')])
}

describe('the page of what changed is the release\'s to write', () => {
  it('no test holds what docs/changelog.md says: a source file that names the page is in the list, with why it holds nothing of it, and a file that names it no more leaves the list', () => {
    const walked = sources()
    // Reading nothing is no pass: the walk holds a test of each suite, a script and a browser case.
    expect(walked.map(([file]) => file)).toEqual(expect.arrayContaining(['src/changelogNotHeld.test.ts', 'cli/keptSaid.test.ts', 'server/render.names.test.ts', 'mcp/mcp.test.ts', 'scripts/name-guard.mjs', 'e2e/stage-room.spec.ts']))
    const naming = walked.filter(([, text]) => NAMES_THE_PAGE.test(text)).map(([file]) => file)
    expect(naming.filter((file) => !(file in NAMED)).map((file) => `${file} names docs/changelog.md. ${RULE}`)).toEqual([])
    expect(Object.keys(NAMED).filter((file) => !naming.includes(file))).toEqual([])
  })
})
