import { spawnSync } from 'node:child_process'
import { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it, type TestContext } from 'vitest'
import { changeIn, declarationWith, declarationWithTech, declaredIn, textsIn, TYPED_ROWS, typedRowsIn, WHOLE_TABLE_ROW, WRAP } from '../scripts/name-write.mjs'
import { trackedFiles } from '../scripts/public-guard.mjs'
import { FIRST_ROWS } from './commands/palette/firstRows'
import { EARLIER, NAME, nameForms, TECH, techForms, type NameWords, type TechForms } from './name.mjs'
import { KEPT_WORD, madeTree, withTechnicalWords } from './testing/nameTree'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const WRITER = join(ROOT, 'scripts', 'name-write.mjs')

const TODAY: NameWords = { display: NAME.display, article: NAME.article, command: NAME.command }

/** The declaration as this checkout has it, and as the made tree has it: the same name, and no earlier one. */
const DECLARED = readFileSync(join(ROOT, 'src', 'name.mjs'), 'utf8')
const DECLARATION = declarationWith(DECLARED, TODAY, [])

/** The technical words that both declare, and the newest of the earlier ones: the made tree spells its home folder with either. */
const TECH_WORDS = { word: TECH.word, earlier: [...TECH.earlier], notYet: [...TECH.notYet], notYetWord: TECH.notYetWord }
const [WORD_BEFORE] = TECH_WORDS.earlier

/** Two made-up names: a short one with the article "an", and a long one with spaces and the article "a", which is longer than today's name whatever today's is. */
const SHORT: NameWords = { display: 'Orb', article: 'an', command: 'orb' }
const LONG_DISPLAY = `Blue Print Works${' Hall'.repeat(Math.max(0, Math.ceil((NAME.display.length - 15) / 5)))}`
const LONG: NameWords = { display: LONG_DISPLAY, article: 'a', command: LONG_DISPLAY.toLowerCase().replaceAll(' ', '-') }

/** A made-up name that is its own command, letter for letter. */
const ONE_WORD: NameWords = { display: 'zorb', article: 'a', command: 'zorb' }

/** What the command says, before it writes, of a new name that is its own command: the rows that it lays, and what a later change will leave. */
const oneWordSaid = (laid: string, left: string) =>
  `The name and its command are one word: where the shape of a place does not tell the name from the command, a row of scripts/name-bare-words.tsv does, and this change lays ${laid}. A later change of the name will leave ${left}`

/** The made tree as it stands before a change: it says today's name. */
const today = () => madeTree(NAME, NAME, DECLARATION)

/** The made tree as it must stand after a change: each copy says the new name, what is left says today's, and the declaration keeps today's as an earlier name. */
const after = (to: NameWords) => madeTree(nameForms(to), NAME, declarationWith(DECLARATION, to, [TODAY]))

/** The folders that this file made: each is put away when its cases have ended. */
const made: string[] = []
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true })
})

/** A tree written into a folder of its own: the folder. */
function planted(tree: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), 'name-write-'))
  made.push(folder)
  for (const [path, text] of Object.entries(tree)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), text)
  }
  return folder
}

/** A tree planted as a checkout of its own, which the command reads in git's order of the paths; nothing, where git makes none. */
function checkedOut(tree: Record<string, string>): string | undefined {
  const folder = planted(tree)
  const git = (...asked: string[]) => spawnSync('git', asked, { cwd: folder }).status === 0
  return git('init', '--quiet') && git('add', '.') ? folder : undefined
}

/** A folder's text files by their paths. */
const treeIn = (folder: string) => Object.fromEntries(textsIn(folder))

/** What the command says that it left in the made tree: the small word by itself in a test, while that word is the command too. */
const LEFT_SAID = NAME.command === KEPT_WORD ? ['Left as it is: the small word by itself, in 1 place of tests. By its letters it may be a spelling that stays, so read each once:', '  src/part.test.ts  1'] : []

/** The line of the spellings that stay, as the made tree has them: a mark inside a file three times, by its shape; and, while the small word is the command too, the two that a row rules kept: where it is not, the made tree writes its three places of that word in shapes that need no row. */
const KEPT_SAID =
  NAME.command === KEPT_WORD
    ? /^ {2}- Kept as they are, by design: 5 places of spellings that files and other programs know: a format id or mark 4, the skill's name 1\.$/
    : /^ {2}- Kept as they are, by design: 6 places of spellings that files and other programs know: a format id or mark 6\.$/

/** The lines of a made tree's pages that a change pushed past the wrap: longer than it after the change, and not before. */
function pushedPast(before: Record<string, string>, turned: Record<string, string>): string[] {
  const pages = Object.keys(turned).filter((path) => path.endsWith('.md'))
  return pages.sort().flatMap((path) => {
    const was = before[path].split('\n')
    return turned[path].split('\n').flatMap((line, nth) => (line.length > WRAP && was[nth].length <= WRAP ? [`${path}:${nth + 1}`] : []))
  })
}

/** What the list says of a command of an earlier name that `bin` still holds: it keeps working, and how it is ended, whole. */
const oldCommandSaid = (old: string) =>
  `  - The old command \`${old}\` keeps working and says the new one: \`npm link\` then lays its link too. To end it: look first whether a package of someone else has the name \`${old}\` on npm (once it is ended, \`npx ${old}\` in this folder asks the registry for it); take its line out of \`bin\` in package.json and in package-lock.json, and where it was the last line there, the comma that then ends the line before it; where it was linked, take its link away too, which npm does not (\`rm "$(npm prefix -g)/bin/${old}"\`; on Windows, reckoned and not tried, the files \`${old}\`, \`${old}.cmd\` and \`${old}.ps1\` in the folder that \`npm prefix -g\` names); and say in docs/changelog.md when it ended, without its letters or with a row of the allowed list in scripts/name-guard.mjs: the guard holds a page to today's name, and a later run of this command would turn the word.`

/** What the list says of today's command after a change. */
const OLD_COMMAND_SAID = oldCommandSaid(NAME.command)

/** What the list says of today's command after a change that left it: the link that it laid, and that it keeps working. */
const leftCommandSaid = (command: string) => [
  `  - Where the command was linked: first \`npm uninstall -g\` with the name that the package had when it was linked (\`${NAME.command}\`, where it was linked under the name that was left last), then \`npm link\`: npm lays no link over one that an old name laid. Until then the old command's link runs this folder, and \`${command}\` is not found.`,
  OLD_COMMAND_SAID,
]

/** The list that the command ends with on the made tree, in the order of the day, for a command and for what it says of the lines to wrap again; `ofTheOld` is what it says of a command that was left: nothing, in a tree that never had another name. */
const byHandSaid = (command: string, wrap: string, ofTheOld = leftCommandSaid(command)) => [
  'By hand, after this, in this order:',
  '  - Build again (`npm run build`): until then the app and the command say the old name.',
  ...ofTheOld,
  expect.stringMatching(KEPT_SAID),
  `  - Wrap again the lines of pages that the new name made longer than 120 letters: ${wrap}.`,
  '  - README.md, the section "The name": write it anew or drop it.',
  `  - The warning about npm (README.md, docs/running.md, docs/api.md): look whether a package of someone else has the name \`${command}\` there.`,
  "  - The repositories' addresses: where a repository gets the new name, turn `repository`, `homepage` and `bugs` in package.json; src/publicRepository.test.ts then names the lines of the pages that follow.",
  `  - The skill: install it again wherever an agent has a copy (\`${command} skill install --force\`).`,
  '  - A release: make it anew (`npm run release`): its folder, its file and its launchers carry the command.',
  "  - The tutorials' films: record them again if they show the name (`npm run clips`).",
]

/** What the guard says of a place that has no shape. */
const SHAPELESS = 'the name stands here in no shape that the guard knows: in running code take it from src/name.mjs; in a page or a test write it as a sentence or a line to type has it'

/** How the command says that it goes on with `--though`. */
const THOUGH_SAID = 'on with --though: the command then writes, says last what the guard fails, and ends with a failure.'

/** How the command's last line ends where it went on and the guard will not pass: the two ways out. */
const WAYS_OUT = 'Take the change back (git), or cure the places that `npm run guard` names'
const SEEN_TODAY = ': the command ends with a failure, so that this is seen today.'

/** What the command says last where it went on and the guard fails so many places of the name, the first of them at `at`, for no shape. Nothing, where the guard passes: the made tree itself holds to its declaration, whatever the checkout's name. */
const guardSaid = (places = 0, at = '') => (places === 0 ? [] : [`Once this change is written the guard fails in ${places} ${places === 1 ? 'place' : 'places'} of the name in the tree's texts, the first at ${at} (${SHAPELESS}). ${WAYS_OUT}${SEEN_TODAY}`])

/** What the command says of the guard, if anything: its last line. */
const ofTheGuard = (said: string[]) => said.filter((line) => line.startsWith('Once this change is written the guard fails'))

/** What the command says of what is not published: it never turns it. */
const HISTORY_SAID = 'HANDOVER.md, CHANGELOG.md and docs/design/ are history: this command never turns them, and they keep the names of their time.'

/** What the command says last: what it left, that what is not published is never turned, and the list by hand. */
const closingSaid = (command: string, wrap: string) => [...LEFT_SAID, HISTORY_SAID, ...byHandSaid(command, wrap)]

/** What the command says last in a tree that never had another name: no word was left, and no command. */
const closingSaidOfOneName = (wrap: string) => [HISTORY_SAID, ...byHandSaid(NAME.command, wrap, [])]

/** The line that the command says of the technical word: in how many places it turned the home folder, the one shape that the made tree spells. */
const techSaid = (places: number) => `The technical word: ${places} ${places === 1 ? 'place' : 'places'}, in the shapes that follow it: the home folder ${places}.`

/** The three files of the made tree that say the home folder and no name: a change of the name alone writes none of them. */
const HOME_FILES = ['docs/home.md', 'src/home.test.ts', 'src/home.ts']

/** The made tree with its three files of the home folder spelled with the earlier technical word, under a declaration. */
const spelledBefore = (declaration = DECLARATION) => madeTree(NAME, NAME, declaration, WORD_BEFORE)

/** The forms of the technical word as the word before today's spells them, and as today's does. */
const [FORMS_BEFORE, FORMS_TODAY] = [WORD_BEFORE, TECH_WORDS.word].map((word) => techForms({ word, earlier: [], notYet: [] }))

/**
 * The files of a made tree that are named with a technical word, and its two lines of running code that name
 * such a file by its letters: the small files of two packs, one in a folder of two words; the skill's first
 * page, whose head says the skill's name, and a page in a folder under it; an example of an extension; the glob
 * of the packs and the import of a shipped example. None holds a spelling that stays.
 */
const namedWith = ({ packFile, skill, extension }: TechForms): Record<string, string> => ({
  [`builtin/hello/${packFile.written}`]: '{ "title": "Hello" }\n',
  [`builtin/two words/${packFile.written}`]: '{ "title": "Two words" }\n',
  [`skills/${skill.written}/SKILL.md`]: `---\nname: ${skill.written}\n---\n\n# What an agent can do\n`,
  [`skills/${skill.written}/references/more.md`]: '# More\n',
  [`src/extend/view/examples/costs${extension.written}`]: '{}\n',
  'src/art/shippedSets.ts': `const SMALL_FILES = import.meta.glob('../../builtin/*/${packFile.written}', { import: 'default', eager: true })\n`,
  'src/extend/icons/contract.ts': `import grammarAlone from './examples/blueprint-grammar${extension.written}'\n`,
})

/** Two files of a made tree that keep the names that they have: a drawing of an older build, and a person's own drawing. */
const KEEP_THEIR_NAMES = { [`src/persistence/testing/old/tiny.${KEPT_WORD}.json`]: '{}\n', [`diagrams/checkout${FORMS_BEFORE.drawing.written}`]: '{}\n' }

/** A tree as a checkout of its own; where git makes none, the row is skipped. */
const asCheckout = (context: TestContext, tree: Record<string, string>) => checkedOut(tree) ?? context.skip('git made no checkout to read')

/** What the command says from the first line of its list on. */
const listOf = (said: string[]) => said.slice(said.indexOf('By hand, after this, in this order:'))

/** The lines to type that give each of those files the name that another word spells: the skill's folder once, for both of its pages. */
const renamesOf = (from: TechForms, to: TechForms) => [
  `git mv builtin/hello/${from.packFile.written} builtin/hello/${to.packFile.written}`,
  `git mv 'builtin/two words/${from.packFile.written}' 'builtin/two words/${to.packFile.written}'`,
  `git mv skills/${from.skill.written} skills/${to.skill.written}`,
  `git mv src/extend/view/examples/costs${from.extension.written} src/extend/view/examples/costs${to.extension.written}`,
]

/** Where the table of what is typed into the list of commands stands in a tree, and a small one for a made tree: TypeScript that imports nothing, some of its rows made by a helper, as the real table's are. */
const TABLE = 'src/commands/palette/firstRows.ts'
const MADE_TABLE = [
  'export interface FirstRows { typed: string; state: string; rule: string }',
  "const inBoth = (typed: string, rule: string): FirstRows[] => ['B0', 'BASIC'].map((state) => ({ typed, state, rule }))",
  "export const FIRST_ROWS: readonly FirstRows[] = [...inBoth('rum', 'as it was'), { typed: 'o-r', state: 'SIM', rule: 'also said' }, { typed: 'qor', state: 'B0', rule: 'as it was' }, { typed: 'Qo R', state: 'B0', rule: 'as it was' }]",
  '',
].join('\n')

/** A made-up name of two words for the made table: it holds “rum” and, capitals aside, “Qo R”; its command alone holds “o-r”; “qor” stands in neither with its letters on end. */
const TWO_WORDS: NameWords = { display: 'Qo Rum', article: 'a', command: 'qo-rum' }

/** What the command says of the list of commands: the sentence of the typed words that the new name holds with the rows under it, or that it could not read the table. */
const ofTheList = (said: string[]) => said.filter((line) => line.startsWith('The letters of the new name or of its command hold ') || line.startsWith('The command could not read ') || line.includes(' > '))

describe('the command that changes the name, on a small made tree', () => {
  it('reads today’s three words, the earlier names and the technical words from the declaration’s text', () => {
    expect(declaredIn(DECLARED)).toEqual({ now: TODAY, earlier: [...EARLIER], tech: TECH_WORDS })
    expect(declaredIn(DECLARATION)).toEqual({ now: TODAY, earlier: [], tech: TECH_WORDS })
    expect(declaredIn(declarationWith(DECLARATION, LONG, [TODAY, SHORT]))).toEqual({ now: LONG, earlier: [TODAY, SHORT], tech: TECH_WORDS })
    const other = { word: 'kit', earlier: ['quib', 'zed'], notYet: ['homeFolder'], notYetWord: 'quib' }
    expect(declaredIn(withTechnicalWords(DECLARATION, other)).tech).toEqual(other)
    expect(() => declaredIn('export const NAME = other')).toThrow('src/name.mjs does not declare the name as this command reads it')
    // A text that declares the name and no technical word is refused in the same sentence, which names all three.
    expect(() => declaredIn(DECLARATION.replace('TECH = techForms(', 'TECH = other('))).toThrow(
      'src/name.mjs does not declare the name as this command reads it: `NAME = nameForms({ display, article, command })`, `EARLIER = Object.freeze([ … ])` and `TECH = techForms({ word, earlier, notYet })`.',
    )
  })

  it('writes the technical words into a declaration’s text: the three on their lines, and the word of the waiting forms on a fourth where notYet names a form; it reads back what it wrote', () => {
    const block = (text: string) => /\bTECH = techForms\(\{[^}]*\}\)/.exec(text)?.[0]
    const waiting = { word: 'kit', earlier: ['quib', 'zed'], notYet: ['healthName', 'fileMark'], notYetWord: 'zed' }
    const written = declarationWithTech(DECLARATION, waiting)
    expect(block(written)).toBe("TECH = techForms({\n  word: 'kit',\n  earlier: ['quib', 'zed'],\n  notYet: ['healthName', 'fileMark'],\n  notYetWord: 'zed',\n})")
    expect(declaredIn(written)).toEqual({ ...declaredIn(DECLARATION), tech: waiting })
    // No form waits, or no word is named: three lines, and the word of the waiting forms is read as the newest earlier one.
    const three = "TECH = techForms({\n  word: 'kit',\n  earlier: ['quib', 'zed'],\n  notYet: [],\n})"
    expect(block(declarationWithTech(DECLARATION, { ...waiting, notYet: [] }))).toBe(three)
    expect(block(declarationWithTech(written, { word: 'kit', earlier: ['quib', 'zed'], notYet: ['fileMark'] }))).toBe(three.replace('[]', "['fileMark']"))
    expect(declaredIn(declarationWithTech(written, { word: 'kit', earlier: ['quib', 'zed'], notYet: ['fileMark'] })).tech).toEqual({ word: 'kit', earlier: ['quib', 'zed'], notYet: ['fileMark'], notYetWord: 'quib' })
    // Nothing but the block is written.
    expect(written.replace(block(written) ?? '', block(DECLARATION) ?? '')).toBe(DECLARATION)
  })

  it.each<[what: string, to: NameWords]>([
    ['a short name', SHORT],
    ['a long name with a space', LONG],
  ])('turns every copy to the letter and leaves what stays, for %s', (_what, to) => {
    const folder = planted(today())
    expect(changeIn(folder, { to })).toMatchObject({ stopped: false })
    expect(treeIn(folder)).toEqual(after(to))
  })

  it('takes a name that is its own command: it lays the row that tells the name where the shape of a line to type would claim it, and says so before it writes', () => {
    const folder = planted(today())
    const { said, stopped } = changeIn(folder, { to: ONE_WORD })
    expect(stopped).toBe(false)
    expect(treeIn(folder)).toEqual(after(ONE_WORD))
    // The made tree's one such place is the page's description. Where today's name is its own command too, that row is there already and follows its line.
    const laid = NAME.display === NAME.command ? '0 such rows' : '1 such row'
    expect(said).toContain(oneWordSaid(laid, 'no place of this tree for a person, where nothing tells the name from the command.'))
  })

  it('changes such a name later as it changes a name that its letters tell: the name and the command each where it belongs, and the laid row gone with its place', () => {
    const folder = planted(today())
    changeIn(folder, { to: ONE_WORD })
    expect(changeIn(folder, { to: SHORT })).toMatchObject({ stopped: false })
    expect(treeIn(folder)).toEqual(madeTree(nameForms(SHORT), NAME, declarationWith(DECLARATION, SHORT, [TODAY, ONE_WORD])))
  })

  it('leaves and lists, at a later change, the word of such a name between two marks in a test where no row rules it', () => {
    const folder = planted(today())
    changeIn(folder, { to: ONE_WORD })
    const test = join(folder, 'src', 'part.test.ts')
    const written = "expect(named()).toBe('zorb')"
    writeFileSync(test, `${readFileSync(test, 'utf8')}${written}\n`)
    const { said } = changeIn(folder, { to: SHORT })
    expect(readFileSync(test, 'utf8').split('\n')).toContain(written)
    // While the small word is today's command too, the made tree's test holds it once more.
    const left = NAME.command === KEPT_WORD ? 2 : 1
    expect(said).toEqual(expect.arrayContaining([`Left as it is: the small word by itself, in ${left} ${left === 1 ? 'place' : 'places'} of tests. By its letters it may be the old name, the old command or a spelling that stays, so read each once:`, `  src/part.test.ts  ${left}`]))
  })

  it('says, before it writes, the places of such a name that no row can tell, lays the row that says so, and leaves them at a later change', () => {
    // A made tree of a name that its letters tell, whatever today's is. A test of it says the name and the command, each before a colon: one line after the change.
    const told = nameForms(SHORT)
    const twins = 'src/twins.test.ts'
    const folder = planted({ ...madeTree(told, told, declarationWith(DECLARATION, SHORT, [])), [twins]: `said('${told.display}: it is drawn')\nsaid('${told.failure}it is drawn')\n` })
    expect(changeIn(folder, { to: ONE_WORD }).said).toContain(oneWordSaid('1 such row', `2 places of this tree for a person, where nothing tells the name from the command: ${twins}:1, ${twins}:2; a row says so of each.`))
    const turned = "said('zorb: it is drawn')\n".repeat(2)
    expect(treeIn(folder)).toMatchObject({ [twins]: turned })
    expect(treeIn(folder)['scripts/name-bare-words.tsv'].split('\n')).toContain(`${twins}\tthe name or the command\tsaid('zorb: it is draw`)
    expect(changeIn(folder, { to: LONG }).said).toEqual(expect.arrayContaining(['Left as it is: the small word by itself, in 2 places of tests. By its letters it may be the old name, the old command or a spelling that stays, so read each once:', `  ${twins}  2`]))
    expect(treeIn(folder)).toMatchObject({ [twins]: turned })
  })

  it('keeps the old command working: `bin` of the two package files holds the new command first and the old one after it, and the old one stays ended once a person took its lines out', () => {
    const folder = planted(today())
    const keys = () => [JSON.parse(treeIn(folder)['package.json']).bin, JSON.parse(treeIn(folder)['package-lock.json']).packages[''].bin].map((bin) => Object.keys(bin))
    expect(changeIn(folder, { to: SHORT }).said).toContain(OLD_COMMAND_SAID)
    expect(keys()).toEqual([['orb', NAME.command], ['orb', NAME.command]])
    // By hand, as the list says: the old command's line goes out of both files.
    for (const manifest of ['package.json', 'package-lock.json']) {
      const text = readFileSync(join(folder, manifest), 'utf8')
      const ended = text.replace(new RegExp(`,\\n\\s*"${NAME.pattern.command}": "cli/bin\\.js"`), '')
      expect(ended).not.toBe(text)
      writeFileSync(join(folder, manifest), ended)
    }
    const ended = changeIn(folder, {}).said
    expect(ended.filter((line) => line.includes('keeps working'))).toEqual([])
    // No key is left that npm would refuse a link for: the link is laid again as it is.
    expect(ended).toContain("  - Run `npm link` again where the command was linked: until then the old command's link runs this folder, and `orb` is not found.")
    expect(keys()).toEqual([['orb'], ['orb']])
    expect(changeIn(folder, { to: LONG }).said).toContain(oldCommandSaid('orb'))
    expect(keys()).toEqual([[LONG.command, 'orb'], [LONG.command, 'orb']])
  })

  it('says the step of the link also where the new name keeps the command while `bin` holds an older one: the link may still be the older name’s, and the old keys of `bin` are the names to try', () => {
    const folder = planted(today())
    changeIn(folder, { to: ONE_WORD })
    const kept = changeIn(folder, { to: { ...ONE_WORD, display: 'Zorb' } }).said
    const link = kept.findIndex((line) => line.includes('npm uninstall -g'))
    expect(kept.slice(link, link + 2)).toEqual([
      `  - Where the command was linked under an older name, and not again since: first \`npm uninstall -g\` with the name that the package had when it was linked (one of the old keys of \`bin\`: \`${NAME.command}\`), then \`npm link\`: npm lays no link over one that an old name laid. Until then the old command's link runs this folder, and \`zorb\` is not found.`,
      OLD_COMMAND_SAID,
    ])
    expect(changeIn(folder, { to: SHORT }).said).toContain(
      `  - Where the command was linked: first \`npm uninstall -g\` with the name that the package had when it was linked (\`zorb\`, where it was linked under the name that was left last; else one of the other old keys of \`bin\`: \`${NAME.command}\`), then \`npm link\`: npm lays no link over one that an old name laid. Until then the old command's link runs this folder, and \`orb\` is not found.`,
    )
  })

  it('says nothing of a link where the new name keeps the command and `bin` holds no old command: the link is the package’s own', () => {
    const told = nameForms(SHORT)
    const { said } = changeIn(planted(madeTree(told, told, declarationWith(DECLARATION, SHORT, []))), { to: { ...SHORT, display: 'Orb Works' } })
    expect(said).toContainEqual(expect.stringMatching(/^The name is Orb Works now /))
    expect(said.filter((line) => line.includes('npm link'))).toEqual([])
  })

  it('says what it turned, what it left and what a person does by hand', () => {
    const { said } = changeIn(planted(today()), { to: LONG })
    // The guide's last line is laid at the wrap for today's name, so the longer name pushes it past, whatever today's is.
    const pushed = pushedPast(today(), after(LONG))
    expect(pushed).toContain('docs/guide.md:7')
    expect(said).toEqual([
      expect.stringMatching(/^The new name is \d+ letters? longer than /),
      `The name is ${LONG.display} now (its article "a", its command \`${LONG.command}\`); ${NAME.display} stays in src/name.mjs as an earlier name.`,
      // The article is turned where the new name's is another than today's.
      `In 9 files: the display name 8 times (its article ${NAME.article === LONG.article ? 0 : 3} times), the command 6 times, 5 lines of package.json and package-lock.json, and 1 link to headings whose anchors changed.`,
      ...closingSaid(LONG.command, pushed.join(', ')),
    ])
  })

  it('reads no file that is not published, so it turns none: a note and a file under the folder keep the name of their time', () => {
    const kept = { 'HANDOVER.md': `${NAME.display} as it stood.\n`, 'docs/design/paper.md': `${NAME.display} was started with \`${NAME.npx} serve\`.\n` }
    const folder = planted({ ...today(), ...kept })
    expect(treeIn(folder)).toEqual(today())
    expect([...changeIn(folder, { to: SHORT }).writes.keys()].filter((path) => path in kept)).toEqual([])
    expect(treeIn(folder)).toEqual(after(SHORT))
    for (const [path, text] of Object.entries(kept)) expect(readFileSync(join(folder, path), 'utf8')).toBe(text)
  })

  it('turns a link to a heading whose anchor changed in a page of a folder below, which names the page by `../`', () => {
    /** The link of the made tree's own page to the guide's heading, as a page one folder below writes it. */
    const fromBelow = (tree: Record<string, string>) => `See [how to run it](../${/guide\.md#[^)]+/.exec(tree['docs/more.md'])?.[0]}).\n`
    const folder = planted({ ...today(), 'docs/deeper/page.md': fromBelow(today()) })
    changeIn(folder, { to: SHORT })
    expect(fromBelow(after(SHORT))).not.toBe(fromBelow(today()))
    expect(treeIn(folder)).toEqual({ ...after(SHORT), 'docs/deeper/page.md': fromBelow(after(SHORT)) })
  })

  it('turns the small word by itself in a comment where a row rules it the command, and leaves one that a row rules kept', () => {
    const folder = planted(today())
    changeIn(folder, { to: SHORT })
    const comments = treeIn(folder)['src/part.ts'].split('\n').filter((line) => line.startsWith('//'))
    // The third says the kept small word, as the made tree writes it for this checkout: it stays to the letter.
    expect(comments).toEqual(["// The title of an Orb window; the port comes from --port, and a run's file is marked arch3d-run.", '// The `orb` command opens one.', today()['src/part.ts'].split('\n')[4]])
  })

  it('changes nothing at a second run, with the same words and with none, and says again what is left and what a person does by hand', () => {
    const folder = planted(today())
    changeIn(folder, { to: SHORT })
    const again = ['No copy says an earlier name in a shape that this command turns: nothing is changed.', ...closingSaid('orb', 'this run turned none; the run that changed the name named them')]
    expect(changeIn(folder, { to: SHORT })).toEqual({ writes: new Map(), said: ['The name is Orb already (its article "an", its command `orb`).', ...again], stopped: false })
    expect(changeIn(folder, {})).toEqual({ writes: new Map(), said: again, stopped: false })
    expect(treeIn(folder)).toEqual(after(SHORT))
  })

  it('names, among the things by hand, a page whose file is named with the old word, with the pages that name it', () => {
    const carried = `how-${NAME.command}-is-made.md`
    const folder = planted({ ...today(), [`docs/${carried}`]: '# How it is made\n', 'docs/index.md': `See [${carried}](${carried}).\n` })
    // The guard knows no shape for the old word in a file's name, and the made tree has no row for it: past that stop.
    expect(changeIn(folder, { to: SHORT, though: true }).said).toContain(
      `  - docs/${carried} carries the old word in its file's name, and docs/index.md names it: \`git mv\` it, with each line that names it and the row of the allowed list in scripts/name-guard.mjs that names it, or leave it.`,
    )
  })

  it('goes back to the name that the product had: the tree is what it was but for the earlier names and the command of the name that was left, which keeps working; its row may be taken out', () => {
    const folder = planted(today())
    expect(changeIn(folder, { to: SHORT }).said.filter((line) => line.includes('`EARLIER`'))).toEqual([])
    expect(changeIn(folder, { to: TODAY }).said).toContain('  - src/name.mjs keeps Orb as an earlier name: if the product never went out under it, take its row out of `EARLIER`, and the line of its command out of `bin`, as said above.')
    expect(treeIn(folder)).toEqual(madeTree(NAME, NAME, declarationWith(DECLARATION, TODAY, [SHORT])))
    expect(Object.keys(JSON.parse(treeIn(folder)['package.json']).bin)).toEqual([NAME.command, 'orb'])
  })

  it('names, on the way back over two names, each name whose row may go, and counts the line of a key of `bin` that only moved', () => {
    const folder = planted(today())
    for (const to of [ONE_WORD, SHORT]) changeIn(folder, { to })
    // The key of the name between moves to the head: one line in each package file, beside the three lines of `name`.
    expect(changeIn(folder, { to: ONE_WORD }).said).toContainEqual(expect.stringContaining(', 5 lines of package.json and package-lock.json, '))
    expect(Object.keys(JSON.parse(treeIn(folder)['package.json']).bin)).toEqual(['zorb', 'orb', NAME.command])
    for (const to of [SHORT]) changeIn(folder, { to })
    expect(changeIn(folder, { to: TODAY }).said).toContain('  - src/name.mjs keeps zorb and Orb as earlier names: if the product never went out under them, take their rows out of `EARLIER`, and the lines of their commands out of `bin`, as said above.')
  })

  it('keeps no row of today’s name among the earlier names where a name comes back with another article', () => {
    const folder = planted(today())
    const capital: NameWords = { display: 'Zorb', article: 'an', command: 'zorb' }
    const back: NameWords = { ...ONE_WORD, article: 'an' }
    for (const to of [ONE_WORD, capital, back]) expect(changeIn(folder, { to })).toMatchObject({ stopped: false })
    expect(declaredIn(treeIn(folder)['src/name.mjs'])).toEqual({ now: back, earlier: [TODAY, capital], tech: TECH_WORDS })
    expect(treeIn(folder)).toEqual(madeTree(nameForms(back), NAME, declarationWith(DECLARATION, back, [TODAY, capital])))
  })

  it('says a page among the kinds of file that hold what it left, where a row of a page says that nothing tells the name from the command', () => {
    // A page of a made tree says the name and the command, each at the start of a line before a colon: one line after the change to a name that is its own command.
    const told = nameForms(SHORT)
    const twins = 'docs/twins.md'
    const folder = planted({ ...madeTree(told, told, declarationWith(DECLARATION, SHORT, [])), [twins]: `${told.display}: it is drawn\n\n${told.failure}it is drawn\n` })
    changeIn(folder, { to: ONE_WORD })
    expect(changeIn(folder, { to: LONG }).said).toEqual(expect.arrayContaining(['Left as it is: the small word by itself, in 2 places of pages. By its letters it may be the old name, the old command or a spelling that stays, so read each once:', `  ${twins}  2`]))
  })

  it('says in which kinds of file it left the small word by itself: a file that is neither source nor a page is named only where one holds it', () => {
    // No row rules the word in that file, so the guard fails it: past that stop.
    const { said } = changeIn(planted({ ...today(), 'docs/data.json': `{ "tool": "${KEPT_WORD}" }\n` }), { to: SHORT, though: true })
    expect(said.filter((line) => line.startsWith('Left as it is'))).toEqual(
      NAME.command === KEPT_WORD ? ['Left as it is: the small word by itself, in 2 places of tests and of files that are neither source nor a page. By its letters it may be a spelling that stays, so read each once:'] : [],
    )
  })

  it('puts right an article that was given wrong: the same name with another article turns the article alone and keeps no earlier name for it', () => {
    const folder = planted(today())
    const slip: NameWords = { ...SHORT, article: 'a' }
    changeIn(folder, { to: slip })
    expect(changeIn(folder, { to: SHORT }).said.slice(0, 2)).toEqual([
      'The article of Orb is "an" now, and was "a": the name and its command stay, and src/name.mjs gets no earlier name.',
      'In 3 files: the display name 0 times (its article 3 times), the command 0 times, 0 lines of package.json and package-lock.json, and 0 links to headings whose anchors changed.',
    ])
    // The tree is the one that the right words give at once, and a third run leaves it so.
    expect(treeIn(folder)).toEqual(after(SHORT))
    expect(changeIn(folder, { to: SHORT }).writes.size).toBe(0)
    expect(treeIn(folder)).toEqual(after(SHORT))
  })

  it('turns an article at a line’s end where the name stands behind a comment’s mark on the next line', () => {
    const other = NAME.article === 'a' ? 'an' : 'a'
    const marked = (article: string, display: string) => ({
      'src/marked.ts': `/**\n * Opens ${article}\n * ${display} drawing.\n */\n// It is ${article}\n// ${display} window.\nexport const marked = 1\n`,
      'scripts/run.sh': `# Starts ${article}\n#   ${display} server.\n`,
      'docs/quote.md': `> Meet ${article}\n> ${display} drawing.\n`,
    })
    const folder = planted({ ...today(), ...marked(NAME.article, NAME.display) })
    const to: NameWords = { ...SHORT, article: other }
    changeIn(folder, { to })
    expect(treeIn(folder)).toEqual({ ...after(to), ...marked(other, 'Orb') })
  })

  it('names a line of a page that the new name pushed past the wrap, and never a row of a table', () => {
    // Both lines are as long as the wrap allows while they say today's name: a row first, then a sentence.
    const page = [`| ${NAME.display} | ${'x'.repeat(113 - NAME.display.length)} |`, '', `${NAME.display} ${'x'.repeat(119 - NAME.display.length)}`, ''].join('\n')
    const { said } = changeIn(planted({ ...today(), 'docs/table.md': page }), { to: LONG })
    const wrap = said.find((line) => line.includes('Wrap again the lines'))
    expect(wrap).toContain('docs/table.md:3')
    expect(wrap).not.toContain('docs/table.md:1')
  })

  it('writes nothing with `dry`, and says what it would turn', () => {
    const folder = planted(today())
    const { writes, said } = changeIn(folder, { to: SHORT, dry: true })
    expect([...writes.keys()].sort()).toEqual(Object.keys(today()).filter((path) => path !== 'cli/commands/serve.ts' && !HOME_FILES.includes(path)).sort())
    expect(said).toContainEqual(expect.stringMatching(/^The name is Orb now /))
    expect(treeIn(folder)).toEqual(today())
  })

  it('says, before it writes a file, each word of the new name that is an ordinary word of the tree, with its places, and goes on', () => {
    const folder = planted(today())
    // "in" has two letters and is not asked; "port" stands in the guide and in a comment; "qorum" stands nowhere.
    const to: NameWords = { display: 'In Port Qorum', article: 'an', command: 'in-port-qorum' }
    let treeWhenSaid = {}
    const { said, stopped } = changeIn(folder, { to, say: () => (treeWhenSaid = treeIn(folder)) })
    expect(said.filter((line) => line.includes('a word of the new name'))).toEqual(['"port", a word of the new name, is an ordinary word of the tree (2 places): look at the command list for that word, and run the cases of src/commands/palette.'])
    expect(said.findIndex((line) => line.includes('a word of the new name'))).toBeLessThan(said.findIndex((line) => line.startsWith('The name is ')))
    expect(treeWhenSaid).toEqual(today())
    expect(stopped).toBe(false)
    expect(treeIn(folder)).toEqual(after(to))
  })

  it('says in one line that a name which begins with a small letter or a digit begins sentences so, and nothing of a name with a capital', () => {
    const small = (to: NameWords) => changeIn(planted(today()), { to, dry: true }).said.filter((line) => line.includes('begins with no capital letter'))
    const said = ['The new name begins with no capital letter: a sentence that begins with the name begins so too, in the pages and in what the app says.']
    expect(small(ONE_WORD)).toEqual(said)
    expect(small({ display: '3zorb', article: 'a', command: '3zorb' })).toEqual(said)
    expect(small(SHORT)).toEqual([])
  })

  it('says in one line how many letters longer the new name is, and nothing of a name that is no longer', () => {
    /** What the command says of the length of a made-up name that has so many letters more than today's. */
    const lengthSaid = (more: number) => changeIn(planted(today()), { to: { display: `Q${'o'.repeat(NAME.display.length + more - 1)}`, article: 'a', command: 'qorum' }, dry: true }).said.filter((line) => line.startsWith('The new name is '))
    const look = "look at the export window's list, and run src/export/dialog/settings.test.ts, which holds its longest line."
    expect(lengthSaid(1)).toEqual([`The new name is 1 letter longer than ${NAME.display}: ${look}`])
    expect(lengthSaid(4)).toEqual([`The new name is 4 letters longer than ${NAME.display}: ${look}`])
    expect(lengthSaid(0)).toEqual([])
  })

  it('says, before it writes and in a dry run, each word that the table of first rows types into the list of commands and the new name or its command holds, with every row that types it by its title, and goes on', () => {
    const tree = { ...today(), [TABLE]: MADE_TABLE }
    const rows = (...typings: string[]) => [...typings.map((typing) => `  src/commands/palette/firstRows.test.ts > ${typing}`), '  src/commands/palette/cfnTypeRows.test.ts > leave every typing of the table of first rows with the rows it has, in their order']
    const expected = ['The letters of the new name or of its command hold 3 words that src/commands/palette/firstRows.ts types into the list of commands: “rum”, “o-r” and “Qo R”. The list finds a command by letters on end, so after the change each of these words finds each command whose title says the name, and a row that types one of them turns red where such a command comes among its first rows. After the change, look at the list for each of these words, run src/commands/palette, and turn the rows of the table that are red. The rows that may turn:', ...rows('“rum” in B0: as it was', '“rum” in BASIC: as it was', '“o-r” in SIM: also said', '“Qo R” in B0: as it was')]
    const folder = planted(tree)
    let treeWhenSaid = {}
    const { said, stopped } = changeIn(folder, { to: TWO_WORDS, say: () => (treeWhenSaid = treeIn(folder)) })
    expect(ofTheList(said)).toEqual(expected)
    expect(said.indexOf(expected[0])).toBeLessThan(said.findIndex((line) => line.startsWith('The name is ')))
    expect(treeWhenSaid).toEqual(tree)
    expect(stopped).toBe(false)
    expect(treeIn(folder)['index.html']).toContain('<title>Qo Rum</title>')
    expect(ofTheList(changeIn(planted(tree), { to: TWO_WORDS, dry: true }).said)).toEqual(expected)
    // One word that the name holds has its own sentence.
    expect(ofTheList(changeIn(planted(tree), { to: { display: 'Zorum', article: 'a', command: 'zorum' }, dry: true }).said)).toEqual(['The letters of the new name or of its command hold “rum”, a word that src/commands/palette/firstRows.ts types into the list of commands. The list finds a command by letters on end, so after the change that word finds each command whose title says the name, and a row that types it turns red where such a command comes among its first rows. After the change, look at the list for that word, run src/commands/palette, and turn the rows of the table that are red. The rows that may turn:', ...rows('“rum” in B0: as it was', '“rum” in BASIC: as it was')])
  })

  it('says nothing of the list of commands for a new name that holds no word of the table, and where the tree has no table', () => {
    const said = (tree: Record<string, string>, to: NameWords) => ofTheList(changeIn(planted(tree), { to, dry: true }).said)
    expect(said({ ...today(), [TABLE]: MADE_TABLE }, SHORT)).toEqual([])
    expect(said(today(), TWO_WORDS)).toEqual([])
  })

  it('says that it could not read the table, and why, where Node cannot load it, and goes on', () => {
    // An enum is TypeScript that Node does not erase.
    const folder = planted({ ...today(), [TABLE]: 'export enum State {\n  B0,\n}\nexport const FIRST_ROWS = []\n' })
    const { said, stopped } = changeIn(folder, { to: SHORT })
    expect(ofTheList(said)).toEqual([expect.stringMatching(/^The command could not read src\/commands\/palette\/firstRows\.ts, the table of what is typed into the list of commands \(SyntaxError[^\n]*\): it does not say which of its words the new name holds\. After the change, run src\/commands\/palette\.$/)])
    expect(stopped).toBe(false)
    expect(treeIn(folder)['index.html']).toContain('<title>Orb</title>')
  })

  it('changes no file while the declaration holds no earlier name and no earlier technical word', () => {
    const tree = madeTree(NAME, NAME, withTechnicalWords(DECLARATION, { ...TECH_WORDS, earlier: [], notYet: [] }))
    const folder = planted(tree)
    expect(changeIn(folder, {})).toEqual({ writes: new Map(), said: ['src/name.mjs declares no earlier name and no earlier technical word: there is nothing to turn.'], stopped: false })
    expect(treeIn(folder)).toEqual(tree)
  })

  it.each<[what: string, to: NameWords, why: string]>([
    ['a display name with a mark', { ...SHORT, display: 'Or/b' }, 'The display name may not hold /'],
    ['a command in capitals', { ...SHORT, command: 'Orb' }, 'The command is small letters and digits'],
    ['an article that is none', { ...SHORT, article: 'the' }, 'The article is "a" or "an".'],
    ['a display name with a character that is not seen', { ...SHORT, display: 'Or\u200bb' }, 'The display name may not hold a character that is not seen (U+200B, its character 3, behind r)'],
  ])('refuses %s, as the declaration does, and writes nothing', (_what, to, why) => {
    const folder = planted(today())
    expect(() => changeIn(folder, { to })).toThrow(why)
    expect(treeIn(folder)).toEqual(today())
  })

  /** The made-up name that is its own command, written with a capital; and a name of several words that has its command. */
  const CAPITAL: NameWords = { display: 'Zorb', article: 'a', command: 'zorb' }
  const SEVERAL: NameWords = { display: 'Zorb Works', article: 'a', command: 'zorb' }

  it.each<[what: string, road: NameWords[], earlier: NameWords[]]>([
    ['gives a name that is its own command a capital later', [ONE_WORD, CAPITAL], [TODAY, ONE_WORD]],
    ['takes the capitals from a name, and gives them back', [CAPITAL, ONE_WORD, CAPITAL], [TODAY, ONE_WORD]],
    // The road that ended with the command written where the name belongs: the older name took every place of the small word for its command.
    ['changes a name that lost its capitals to another word', [CAPITAL, ONE_WORD, SHORT], [TODAY, CAPITAL, ONE_WORD]],
    ['changes a name that was given its capital to another word', [ONE_WORD, CAPITAL, SHORT], [TODAY, ONE_WORD, CAPITAL]],
  ])('%s: the places of the name turn, the places of the command stay, and the tree is what the last name gives at once, but for the earlier names and their commands in `bin`', (_what, road, earlier) => {
    const folder = planted(today())
    for (const to of road) expect(changeIn(folder, { to })).toMatchObject({ stopped: false })
    const last = road[road.length - 1]
    expect(treeIn(folder)).toEqual(madeTree(nameForms(last), NAME, declarationWith(DECLARATION, last, earlier)))
  })

  /** The made-up word as a name with another command than itself. */
  const OTHER_COMMAND: NameWords = { ...ONE_WORD, command: 'zrb' }

  // The roads beside those that stop: the word of a name gets another command, and nothing of the declaration has that word as its command with another name.
  it.each<[what: string, road: NameWords[], earlier: NameWords[]]>([
    ['a name that is its own command gets a capital and another command at once', [ONE_WORD, { ...CAPITAL, command: 'zrb' }], [TODAY, ONE_WORD]],
    ['a name with a capital gets another command, and keeps its letters', [CAPITAL, { ...CAPITAL, command: 'zrb' }], [TODAY, CAPITAL]],
    ['a word in small letters is given at once with another command', [OTHER_COMMAND], [TODAY]],
  ])('goes on where %s: the tree is what the last name gives at once, but for the earlier names and their commands in `bin`', (_what, road, earlier) => {
    const folder = planted(today())
    for (const to of road) expect(changeIn(folder, { to })).toMatchObject({ stopped: false })
    const last = road[road.length - 1]
    expect(treeIn(folder)).toEqual(madeTree(nameForms(last), NAME, declarationWith(DECLARATION, last, earlier)))
  })

  /** The small word of the spellings that stay as a name that is its own command, and the same word with a capital. */
  const KEPT: NameWords = { display: KEPT_WORD, article: 'an', command: KEPT_WORD }
  const KEPT_CAPITAL: NameWords = { ...KEPT, display: `${KEPT_WORD[0].toUpperCase()}${KEPT_WORD.slice(1)}` }

  /** What the stop says of two names that are one word in other capitals where that word is the kept word, before it says how the new one can be had. */
  const keptTwinsSaid = (to: NameWords, twin: NameWords) =>
    `${to.display} and ${twin.display} are one word in other capitals with one command, and one of them is that word itself. That word is also the small word of the spellings that stay, which tests write by itself: there no place of the name can be told from a place of the command or of such a spelling. Nothing is written.`

  /** What the stop says of two names of one command that are not one word in other capitals, before it says how the new one can be had. */
  const oneCommandSaid = (to: NameWords, twin: NameWords) =>
    `${to.display} and ${twin.display} have one command, \`${to.command}\`, and one of them is that word itself. No place of the name can then be told from a place of the command: the command carries such a change only between a word and itself in other capitals. Nothing is written.`

  /** What the stop says of a new name that is, letter for letter, the command of a name of the declaration, and has another command, before it says how it can be had. */
  const heldCommandSaid = (to: NameWords, holder: NameWords) =>
    `${holder.display} has the command \`${holder.command}\`, and the new name is that word, letter for letter, with another command, \`${to.command}\`. No place of that command, standing by itself, can then be told from a place of the new name. Nothing is written.`

  /** The kept small word as a name with another command; a second name of several words with the made-up word as its command; and how the stop says the first two. */
  const KEPT_OTHER: NameWords = { ...KEPT, command: 'a3dx' }
  const STUDIO: NameWords = { ...SEVERAL, display: 'Zorb Studio' }
  const [otherSaid, keptOtherSaid] = [OTHER_COMMAND, KEPT_OTHER].map((to) => `${to.display} with the command \`${to.command}\``)

  /** What a stop ends with where no change that is taken back gives a name whose word is the kept small word. */
  const neverSaid = (what: string) => `This command cannot give ${what}, whatever change is taken back: \`${KEPT_WORD}\` is the small word of the spellings that stay, and every tree holds it.`

  // The changes that the command does not carry: two names of one command, and a new name that is the command of a name of the declaration. Each ending of the sentence once for each.
  it.each<[what: string, now: NameWords, earlier: NameWords[], to: NameWords, said: string]>([
    ['the kept small word as the name, after the same word with a capital: no tree back is free of that word', KEPT_CAPITAL, [SHORT], KEPT, `${keptTwinsSaid(KEPT, KEPT_CAPITAL)} ${neverSaid(KEPT.display)}`],
    ['the kept small word as the name, where its capital is the first name of the declaration', KEPT_CAPITAL, [], KEPT, `${keptTwinsSaid(KEPT, KEPT_CAPITAL)} ${KEPT_CAPITAL.display} is the first name of src/name.mjs, so there is no change to take back: this command cannot give ${KEPT.display}.`],
    ['the capital that the kept small word had before it was lowered, which is the way back', KEPT, [KEPT_CAPITAL], KEPT_CAPITAL, `${keptTwinsSaid(KEPT_CAPITAL, KEPT)} To have ${KEPT_CAPITAL.display}: take the change to ${KEPT.display} back (git).`],
    [
      'a name of several words whose command is a name of the declaration, letter for letter',
      ONE_WORD,
      [SHORT],
      SEVERAL,
      `${oneCommandSaid(SEVERAL, ONE_WORD)} To have Zorb Works: take the change to zorb back (git), and run this command once from the name that the tree then has, Orb.`,
    ],
    ['the word itself after two names of several words that had it as their command: the tree to go back to is the one before the first of them', STUDIO, [SHORT, SEVERAL], ONE_WORD, `${oneCommandSaid(ONE_WORD, STUDIO)} To have zorb: go back (git) to the tree as it was before Zorb Works was given, and run this command once from the name that the tree then has, Orb.`],
    [
      'the word itself where the first name that the declaration lists had it as its command, as after a way back by the command',
      SHORT,
      [SEVERAL],
      ONE_WORD,
      `${oneCommandSaid(ONE_WORD, SEVERAL)} Zorb Works is the first name that src/name.mjs lists: where the product had a name before it, go back (git) to the tree as it was before Zorb Works was given, and run this command once from there; where it had none, this command cannot give zorb.`,
    ],
    ['another command for a name that is its own command', ONE_WORD, [SHORT], OTHER_COMMAND, `${heldCommandSaid(OTHER_COMMAND, ONE_WORD)} To have ${otherSaid}: take the change to zorb back (git), and run this command once from the name that the tree then has, Orb.`],
    ['a name without its capital and with another command at once', CAPITAL, [SHORT], OTHER_COMMAND, `${heldCommandSaid(OTHER_COMMAND, CAPITAL)} To have ${otherSaid}: take the change to Zorb back (git), and run this command once from the name that the tree then has, Orb.`],
    ['the word of an earlier name that was its own command, with another command, after a name between', LONG, [SHORT, ONE_WORD], OTHER_COMMAND, `${heldCommandSaid(OTHER_COMMAND, ONE_WORD)} To have ${otherSaid}: go back (git) to the tree as it was before zorb was given, and run this command once from the name that the tree then has, Orb.`],
    [
      'the small word of the first name of the declaration with another command',
      KEPT_CAPITAL,
      [],
      KEPT_OTHER,
      `${heldCommandSaid(KEPT_OTHER, KEPT_CAPITAL)} ${KEPT_CAPITAL.display} is the first name of src/name.mjs, so there is no change to take back: this command cannot give ${keptOtherSaid}.`,
    ],
    ['the kept small word with another command, after another name', SHORT, [KEPT_CAPITAL], KEPT_OTHER, `${heldCommandSaid(KEPT_OTHER, KEPT_CAPITAL)} ${neverSaid(keptOtherSaid)}`],
  ])('stops before %s, with `though` and with `dry` too, and writes nothing', (_what, now, earlier, to, said) => {
    const told = nameForms(now)
    const tree = madeTree(told, told, declarationWith(DECLARATION, now, earlier))
    const folder = planted(tree)
    for (const asked of [{}, { though: true }, { dry: true }]) expect(changeIn(folder, { to, ...asked })).toEqual({ writes: new Map(), said: [said], stopped: true })
    expect(treeIn(folder)).toEqual(tree)
  })

  /** The last two lines of a stop for the letters of a new name. */
  const STOP_SAID = [
    'The guard finds a name by its letters, anywhere and in any capitals: after the change it would read each of these places as the name, and fail at each that is no spelling of it.',
    'Nothing is written. Take another name, or change these places and run the command again. With --though the command goes on: each of these places must then get a shape or a row of the allowed list of scripts/name-guard.mjs, by hand, and a later change of the name, the way back too, will turn each of them that stands by itself.',
  ]

  it('stops with the places where the letters of a new word already stand in the tree, and goes on with `though`', () => {
    const folder = planted(today())
    const to: NameWords = { display: 'Guide', article: 'a', command: 'guide' }
    // The list names the guide by its path in each row that it has for it: two while the kept small word is the command too, and else one.
    const rows = today()['scripts/name-bare-words.tsv'].split('\n').flatMap((row, nth) => (row.startsWith('docs/guide.md') ? [`scripts/name-bare-words.tsv:${nth + 1}`] : []))
    const places = ['docs/more.md:3', ...rows]
    expect(changeIn(folder, { to })).toEqual({
      writes: new Map(),
      said: [`The letters of the new name and its command, "guide", stand in the tree already, in ${places.length} places: ${places.join(', ')}.`, ...STOP_SAID],
      stopped: true,
    })
    expect(treeIn(folder)).toEqual(today())
    expect(changeIn(folder, { to, though: true })).toMatchObject({ stopped: false })
    expect(treeIn(folder)['index.html']).toContain('<title>Guide</title>')
  })

  it('stops where the letters of a new name stand inside other words, as the guard would find them, and says which word stands how often', () => {
    const folder = planted(today())
    // "raw" is no word of the made tree: it stands inside "draw" and "drawing". "port" is a word of it, and stands inside "export" and "import" too.
    // Where today's name is its own command, the list holds a row for the page's description, with the "draw" beside the name.
    const inTheList = NAME.display === NAME.command ? ['scripts/name-bare-words.tsv:3'] : []
    expect(changeIn(folder, { to: { display: 'Raw', article: 'a', command: 'raw' } })).toEqual({
      writes: new Map(),
      said: [`The letters of the new name and its command, "raw", stand in the tree already, in ${3 + inTheList.length} places (the first inside \`draw\`): ${['index.html:4', ...inTheList, 'src/part.ts:6', 'src/part.ts:6'].join(', ')}.`, ...STOP_SAID],
      stopped: true,
    })
    expect(changeIn(folder, { to: { display: 'Raw Ink', article: 'a', command: 'port' } }).said).toEqual(['The letters of the new command, "port", stand in the tree already, in 8 places (the first inside `export`): cli/commands/serve.ts:1, docs/guide.md:3, docs/guide.md:4, docs/guide.md:4, src/part.ts:1, src/part.ts:3, src/part.ts:3, src/part.ts:6.', ...STOP_SAID])
    expect(treeIn(folder)).toEqual(today())
  })

  it('stops where running code still types the name and names the file; with `though` it goes on and leaves that code', () => {
    const typed = `export const TITLE = '${NAME.display}'\n`
    const folder = planted({ ...today(), 'src/typed.ts': typed })
    expect(changeIn(folder, { to: SHORT })).toEqual({
      writes: new Map(),
      said: [
        'Running code still types an earlier name, in 1 place of 1 file: src/typed.ts.',
        'This command turns no code: there the name is taken from src/name.mjs (`npm run guard` names each place).',
        'Nothing is written. With --though the command goes on and leaves that code as it is.',
      ],
      stopped: true,
    })
    expect(treeIn(folder)).toEqual({ ...today(), 'src/typed.ts': typed })
    expect(changeIn(folder, { to: SHORT, though: true })).toMatchObject({ stopped: false })
    expect(treeIn(folder)).toEqual({ ...after(SHORT), 'src/typed.ts': typed })
  })

  it('turns, without new words, what is left of an earlier name: a page that was written before the change', () => {
    const folder = planted(today())
    changeIn(folder, { to: LONG })
    writeFileSync(join(folder, 'docs', 'late.md'), `${NAME.withCapitalArticle} server starts with \`${NAME.npx} serve\`.\n`)
    expect(changeIn(folder, {}).said[0]).toBe(`Turned what was left of ${NAME.display} into ${LONG.display}.`)
    expect(treeIn(folder)).toEqual({ ...after(LONG), 'docs/late.md': `A ${LONG.display} server starts with \`npx ${LONG.command} serve\`.\n` })
  })

  it('turns an earlier name of several words that a page writes across a line’s end, or with two spaces', () => {
    const folder = planted(today())
    changeIn(folder, { to: LONG })
    const [first, ...others] = LONG.display.split(' ')
    writeFileSync(join(folder, 'docs', 'late.md'), `Open ${first}\n${others.join(' ')} and draw. ${first}  ${others.join(' ')} draws.\n`)
    changeIn(folder, { to: SHORT })
    expect(treeIn(folder)['docs/late.md']).toBe('Open Orb and draw. Orb draws.\n')
  })

  it.each<[what: string, longer: NameWords, page: (name: string) => string]>([
    ['its last word', SEVERAL, (name) => `${name} works without one.\n`],
    ['its first word', { ...SEVERAL, display: 'Local Zorb' }, (name) => `Start a local ${name} here.\n`],
    ['its first and its last word at once', { ...SEVERAL, display: 'Local Zorb Works' }, (name) => `A local ${name} works here.\n`],
  ])('turns, at the change after it, a name of several words that lost %s where that word stands beside the name as an ordinary word, and the guard passes at each step', (_what, longer, page) => {
    const folder = planted({ ...today(), 'docs/beside.md': page(NAME.display) })
    // The guard says of the page nothing at any step: what it says is of the made tree itself.
    for (const to of [longer, CAPITAL, SHORT]) {
      const change = changeIn(folder, { to })
      expect(change.stopped).toBe(false)
      expect(change).not.toHaveProperty('guardFails')
    }
    expect(treeIn(folder)['docs/beside.md']).toBe(page('Orb'))
  })

  it.each<[what: string, display: string]>([
    ['is a word of the command line', 'Orb Serve'],
    ['begins one', 'Orb Ser'],
  ])('gives a name of several words whose first word is the new command and whose second %s: the lines to type say the new command with its word, the guard passes, and a change after it to one word leaves what that change leaves when it is made at once', (_what, display) => {
    // A page that types the command as a launcher too: the letters before it are a dot and a slash.
    const launched = (command: string) => ({ 'docs/release.md': `Or \`./${command} serve\` in the folder of a release.\n` })
    const folder = planted({ ...today(), ...launched(NAME.command) })
    const several: NameWords = { display, article: 'an', command: 'orb' }
    const first = changeIn(folder, { to: several })
    expect(first).toMatchObject({ stopped: false })
    expect(first).not.toHaveProperty('guardFails')
    expect(treeIn(folder)).toEqual({ ...after(several), ...launched('orb') })
    expect(treeIn(folder)['docs/guide.md']).toContain('`npx orb serve`, or `orb serve --port 0`')
    const second = changeIn(folder, { to: SHORT })
    expect(second).toMatchObject({ stopped: false })
    expect(second).not.toHaveProperty('guardFails')
    // But for the declaration's row of the name between, and nothing else.
    expect(treeIn(folder)).toEqual({ ...after(SHORT), ...launched('orb'), 'src/name.mjs': declarationWith(DECLARATION, SHORT, [TODAY, several]) })
  })

  it('does not stop for the letters of a new name that stand only in the anchors of headings: a link to the heading that says the old name follows its heading', () => {
    const folder = planted(today())
    const [two, last]: NameWords[] = [{ display: 'Orb Hall', article: 'an', command: 'orb' }, { display: 'Hall', article: 'a', command: 'hall' }]
    changeIn(folder, { to: two })
    // The links name the heading "Running Orb Hall" by its anchor, which holds the letters of the name that comes.
    expect(changeIn(folder, { to: last })).toMatchObject({ stopped: false })
    expect(treeIn(folder)).toEqual(madeTree(nameForms(last), NAME, declarationWith(DECLARATION, last, [TODAY, two])))
  })

  it('stops, and writes nothing, where the guard would not pass once the change is written: it says in how many places of the name, the first of them in the guard’s words, and how to go on; a dry run says the same', () => {
    // A page holds the kept small word inside a longer word: no shape, before the change and after it.
    const odd = { ...today(), 'docs/odd.md': `Draw it ${KEPT_WORD}ish.\n` }
    const folder = planted(odd)
    const stop = changeIn(folder, { to: SHORT })
    expect(stop).toMatchObject({ stopped: true, writes: new Map() })
    expect(stop.said.slice(-3)).toEqual([
      "This change would leave 1 place of the name in the tree's texts that the guard fails. It is, in the guard's words:",
      `  docs/odd.md:1  ${SHAPELESS}`,
      `Nothing is written. Go ${THOUGH_SAID}`,
    ])
    expect(changeIn(folder, { to: SHORT, dry: true })).toEqual(stop)
    expect(treeIn(folder)).toEqual(odd)
    // A change that would leave no such place says nothing of the guard, and ends well.
    const right = changeIn(planted(today()), { to: SHORT })
    expect(right).toMatchObject({ stopped: false })
    expect(right).not.toHaveProperty('guardFails')
    expect(ofTheGuard(right.said)).toEqual([])
  })

  it('goes on past that stop with `though`: it writes, says last in how many places of the name the guard fails and the first of them, with the two ways out, and ends with a failure; a dry run says the same', () => {
    const folder = planted(today())
    // The letters of the new name stand in the tree as an ordinary word: past that stop too, the guard reads each such place as the name.
    const asked = { to: { display: 'Guide', article: 'a', command: 'guide' }, though: true }
    const dry = changeIn(folder, { ...asked, dry: true })
    expect(dry).toMatchObject({ stopped: false, guardFails: true })
    expect(dry.said.slice(-1)).toEqual(guardSaid(1, 'docs/more.md:3'))
    expect(treeIn(folder)).toEqual(today())
    expect(changeIn(folder, asked)).toEqual(dry)
    expect(treeIn(folder)['index.html']).toContain('<title>Guide</title>')
  })

  it('names one way more where every failing place spells the letters of an earlier name alone: that name’s row taken out of the declaration, which is seen to leave none of them failing', () => {
    const folder = planted(today())
    changeIn(folder, { to: { display: 'Guide', article: 'a', command: 'guide' }, though: true })
    // The page's link still names the file guide.md: after the next change those letters are an earlier name's.
    const theirs = 'It fails for the letters of Guide alone, an earlier name of src/name.mjs once the change is written.'
    const rowOut = 'where the product never went out under Guide, take its row out of `EARLIER`, and `guide` out of `bin`'
    const stop = changeIn(folder, { to: SHORT })
    expect(stop.stopped).toBe(true)
    expect(stop.said.slice(-4)).toEqual([
      "This change would leave 1 place of the name in the tree's texts that the guard fails. It is, in the guard's words:",
      `  docs/more.md:3  ${SHAPELESS}`,
      theirs,
      `Nothing is written. Go ${THOUGH_SAID} After it, ${rowOut}: that leaves none of these places failing.`,
    ])
    const { said, guardFails } = changeIn(folder, { to: SHORT, though: true })
    expect(guardFails).toBe(true)
    expect(said.slice(-1)).toEqual([`Once this change is written the guard fails in 1 place of the name in the tree's texts, the first at docs/more.md:3 (${SHAPELESS}). ${theirs} ${WAYS_OUT}, or, ${rowOut}, which leaves none of these places failing${SEEN_TODAY}`])
    // That way, taken: the command reads the tree again, and the guard passes its places.
    writeFileSync(join(folder, 'src', 'name.mjs'), declarationWith(DECLARATION, SHORT, [TODAY]))
    expect(changeIn(folder, { dry: true })).not.toHaveProperty('guardFails')
  })

  it('stops as well where the change would leave a line of the declaration’s own files that the guard fails: a sentence there that spells the new name', () => {
    const own = { ...today(), 'src/name.mjs': `// A drawing may be an orb.\n${DECLARATION}` }
    const folder = planted(own)
    const lines = "1 line of the declaration's own files, where a sentence spells a name in letters: src/name.mjs:1."
    const stop = changeIn(folder, { to: SHORT })
    expect(stop.stopped).toBe(true)
    expect(stop.said.slice(-2)).toEqual([`This change would leave the guard failing at ${lines}`, `Nothing is written. Take another name; or go ${THOUGH_SAID}`])
    expect(treeIn(folder)).toEqual(own)
    const { said, guardFails } = changeIn(folder, { to: SHORT, though: true })
    expect(guardFails).toBe(true)
    expect(said.slice(-1)).toEqual([`Once this change is written the guard fails at ${lines} ${WAYS_OUT}${SEEN_TODAY}`])
  })

  it('turns an earlier name of several words across the end of a comment’s line and of a quoted line: the next line’s mark stands between two of its words', () => {
    const folder = planted(today())
    changeIn(folder, { to: LONG })
    const [first, ...others] = LONG.display.split(' ')
    const rest = others.join(' ')
    writeFileSync(join(folder, 'src', 'late.ts'), `// Opens ${first}\n// ${rest} here.\n/**\n * Closes ${first}\n * ${rest} there.\n */\nexport const late = 1\n`)
    writeFileSync(join(folder, 'docs', 'late.md'), `> Meet ${first}\n> ${rest} now.\n`)
    changeIn(folder, { to: SHORT })
    expect(treeIn(folder)).toMatchObject({ 'src/late.ts': '// Opens Orb here.\n/**\n * Closes Orb there.\n */\nexport const late = 1\n', 'docs/late.md': '> Meet Orb now.\n' })
  })

  it('leaves whole a heading, a quoted line, an item of a list and a comment of a file of data that stand under a line which ends with the first words of an earlier name: the mark is no wrapped line’s', () => {
    const folder = planted(today())
    changeIn(folder, { to: LONG })
    const words = LONG.display.split(' ')
    const [head, last] = [words.slice(0, -1).join(' '), words[words.length - 1]]
    const under = {
      'docs/under.md': `Last year they painted for ${head}\n# ${last} of the year\n\nThe team of ${head}\n> ${last} well, somebody said\n\nWhat it does at ${head}\n* ${last}\n* Plays\n`,
      'docs/site.yml': `title: ${head}\n# ${last} only on Linux\n`,
    }
    for (const [path, text] of Object.entries(under)) writeFileSync(join(folder, path), text)
    expect(changeIn(folder, { to: SHORT })).toMatchObject({ stopped: false })
    expect(treeIn(folder)).toMatchObject(under)
  })

  // To the one who may do anything on a computer no file is closed, so there this stop cannot be seen.
  it.skipIf(process.getuid?.() === 0)('stops before the first write where a file that it would turn cannot be written, says which, and writes nothing', () => {
    const folder = planted(today())
    chmodSync(join(folder, 'docs', 'more.md'), 0o444)
    expect(changeIn(folder, { to: SHORT })).toEqual({ writes: new Map(), said: ['Nothing is written: 1 of the 9 files that the change would write cannot be written: docs/more.md.'], stopped: true })
    expect(treeIn(folder)).toEqual(today())
  })

  it('says, where a write fails all the same, how many files were written before it and how the tree is given back', () => {
    const folder = planted(today())
    // The declaration is written last. It becomes a folder after the look at every path: nobody writes a text into a folder.
    const spoil = () => {
      rmSync(join(folder, 'src', 'name.mjs'))
      mkdirSync(join(folder, 'src', 'name.mjs'))
    }
    expect(() => changeIn(folder, { to: SHORT, say: spoil })).toThrow(/^EISDIR.*\. 8 of 9 files were written before that, so the tree is half turned: `git checkout -- \.` gives the tree back\.$/)
  })

  /** What the command says of the paths that it did not write: a link, or a file that has a second name. */
  const notWritten = (path: string) => `Not written, because this command writes through no link and into no file that has a second name: ${path}. What a link names, and what such a file holds, still says an earlier name: make the link anew, or turn the file, by hand.`

  it('writes into no file that has a second name: the file may lie outside the tree, and stays as it is under both names', () => {
    const notes = `My ${NAME.display} notes.\n`
    const [folder, outside] = [planted(today()), planted({ 'notes.md': notes })]
    linkSync(join(outside, 'notes.md'), join(folder, 'docs', 'twice.md'))
    // What such a file holds still says the old name, which the guard fails: the command stops for it, and goes on with `though`.
    expect(changeIn(folder, { to: SHORT })).toMatchObject({ stopped: true, said: expect.arrayContaining([notWritten('docs/twice.md')]) })
    const { writes, said } = changeIn(folder, { to: SHORT, though: true })
    expect([...writes.keys()]).not.toContain('docs/twice.md')
    expect(said).toContain(notWritten('docs/twice.md'))
    expect(treeIn(outside)).toEqual({ 'notes.md': notes })
    expect(treeIn(folder)).toEqual({ ...after(SHORT), 'docs/twice.md': notes })
  })

  it('writes through no link: a link that names a file by the old name is left as it is, with the file behind it, and said', () => {
    const [folder, outside] = [planted(today()), planted({ [`My ${NAME.display} notes.md`]: 'A file of someone else.\n' })]
    const names = relative(join(folder, 'docs'), join(outside, `My ${NAME.display} notes.md`))
    symlinkSync(names, join(folder, 'docs', 'link.md'))
    const { writes, said } = changeIn(folder, { to: SHORT, though: true })
    expect([...writes.keys()]).not.toContain('docs/link.md')
    expect(said).toContain(notWritten('docs/link.md'))
    expect(readlinkSync(join(folder, 'docs', 'link.md'))).toBe(names)
    expect(treeIn(outside)).toEqual({ [`My ${NAME.display} notes.md`]: 'A file of someone else.\n' })
    expect(treeIn(folder)).toEqual({ ...after(SHORT), 'docs/link.md': names })
  })

  it('names a file with a second name that holds an earlier spelling of the home folder, and writes nothing into it', () => {
    const notes = spelledBefore()['docs/home.md']
    const [folder, outside] = [planted(today()), planted({ 'notes.md': notes })]
    linkSync(join(outside, 'notes.md'), join(folder, 'docs', 'twice.md'))
    const { writes, said } = changeIn(folder, {})
    expect(writes).toEqual(new Map())
    expect(said).toContain(notWritten('docs/twice.md'))
    expect(treeIn(outside)).toEqual({ 'notes.md': notes })
  })
})

describe('the command that changes the name, on a made tree that spells the home folder with an earlier technical word', () => {
  it('turns an earlier technical word in a shape that follows: in a page, in a comment of running code and in a test', () => {
    const folder = planted(spelledBefore())
    const { writes, stopped } = changeIn(folder, {})
    expect([...writes.keys()].sort()).toEqual(HOME_FILES)
    expect(stopped).toBe(false)
    expect(treeIn(folder)).toEqual(today())
  })

  it('turns it where the name itself stays, in a tree that declares no earlier name, and says the technical word’s line alone', () => {
    expect(changeIn(planted(spelledBefore()), {}).said).toEqual([techSaid(3), ...closingSaidOfOneName('there is none')])
    // One place alone, in the test: the page and the comment say today's word already.
    const one = { ...today(), 'src/home.test.ts': spelledBefore()['src/home.test.ts'] }
    expect(changeIn(planted(one), {}).said).toEqual([techSaid(1), ...closingSaidOfOneName('there is none')])
  })

  it('turns it together with a new name, and says both', () => {
    const folder = planted(spelledBefore())
    const { said } = changeIn(folder, { to: SHORT })
    expect(said.slice(said.findIndex((line) => line.startsWith('The name is ')))).toEqual([
      `The name is Orb now (its article "an", its command \`orb\`); ${NAME.display} stays in src/name.mjs as an earlier name.`,
      // The ten files of the name, and the three of the home folder.
      `In 12 files: the display name 8 times (its article ${NAME.article === SHORT.article ? 0 : 3} times), the command 6 times, 5 lines of package.json and package-lock.json, and 1 link to headings whose anchors changed.`,
      techSaid(3),
      ...closingSaid('orb', 'there is none'),
    ])
    expect(treeIn(folder)).toEqual(after(SHORT))
  })

  it('leaves a shape whose form is named in notYet, and counts it among the kept', () => {
    const keptLine = (said: string[]) => said.find((line) => line.startsWith('  - Kept as they are, by design: '))
    // The same tree under a declaration whose home folder follows: none of its places is kept.
    expect(keptLine(changeIn(planted(today()), {}).said)).not.toContain('the home folder')
    const waits = spelledBefore(withTechnicalWords(DECLARATION, { ...TECH_WORDS, notYet: ['homeFolder'] }))
    const folder = planted(waits)
    const { writes, said } = changeIn(folder, {})
    expect(writes).toEqual(new Map())
    expect(said[0]).toBe('No copy says an earlier name in a shape that this command turns: nothing is changed.')
    expect(keptLine(said)).toMatch(/[:,] the home folder 3[,.]/)
    expect(treeIn(folder)).toEqual(waits)
  })

  it('leaves the earlier spellings of the changelog as they are, and says so', () => {
    const [todays, before] = [today(), spelledBefore()].map((tree) => tree['docs/home.md'])
    const log = `# Changelog\n\n${todays}\n${before}`
    const folder = planted({ ...spelledBefore(), 'docs/changelog.md': log })
    const { writes, said } = changeIn(folder, {})
    expect([...writes.keys()]).not.toContain('docs/changelog.md')
    expect(said).toContain(
      '  - docs/changelog.md says 1 earlier spelling of the technical word, which this command leaves: the page tells which spellings are still read. After a change of the technical word, add there the row of the word that was left.',
    )
    expect(treeIn(folder)).toEqual({ ...today(), 'docs/changelog.md': log })
    // A changelog that says today's word alone gets no such line.
    expect(changeIn(planted({ ...spelledBefore(), 'docs/changelog.md': todays }), {}).said.filter((line) => line.includes('docs/changelog.md says'))).toEqual([])
  })

  it('stops, and writes nothing, where running code types a spelling of a shape that follows: the guard would fail it', () => {
    const tree = { ...spelledBefore(), 'src/typed.ts': `export const folder = '${TECH.homeFolder.written}'\n` }
    const folder = planted(tree)
    expect(changeIn(folder, {})).toEqual({
      writes: new Map(),
      said: [
        "This change would leave 1 place of the name in the tree's texts that the guard fails. It is, in the guard's words:",
        '  src/typed.ts:1  the home folder typed in running code, and no list allows it: take it from src/name.mjs (`TECH.homeFolder`)',
        `Nothing is written. Go ${THOUGH_SAID}`,
      ],
      stopped: true,
    })
    expect(treeIn(folder)).toEqual(tree)
  })

  it('changes nothing at a second run', () => {
    const folder = planted(spelledBefore())
    changeIn(folder, {})
    const again = ['No copy says an earlier name in a shape that this command turns: nothing is changed.', ...closingSaidOfOneName('this run turned none; the run that changed the name named them')]
    expect(changeIn(folder, {})).toEqual({ writes: new Map(), said: again, stopped: false })
    expect(treeIn(folder)).toEqual(today())
  })

  /** The made tree with files that are named with the word before today's, or another tree, as a checkout of its own. */
  const namedBefore = (context: TestContext, tree: Record<string, string> = { ...spelledBefore(), ...namedWith(FORMS_BEFORE), ...KEEP_THEIR_NAMES }) => asCheckout(context, tree)

  /** The lines to type that give each of those files the name that today's word spells. */
  const RENAMES = renamesOf(FORMS_BEFORE, FORMS_TODAY)
  const BUILD_AGAIN = '  - Build again (`npm run build`): until then the app and the command say the old name.'

  it('lists, first among the things by hand, a `git mv` line for each file that is named with an earlier technical word: a folder once for every file under it, a path with a space between quotation marks, and no line for a drawing of an older build or for a person’s drawing under diagrams/', (context) => {
    expect(listOf(changeIn(namedBefore(context), {}).said).slice(0, RENAMES.length + 3)).toEqual([
      'By hand, after this, in this order:',
      '  - Rename what is named with an earlier technical word. Run each line as it stands (4 lines):',
      ...RENAMES.map((line) => `    ${line}`),
      expect.stringMatching(/^ {2}- Change the word in /),
    ])
    // One file alone, and a name that holds an apostrophe: the line is one that a shell reads.
    const one = { ...today(), [`builtin/ada's/${FORMS_BEFORE.packFile.written}`]: '{}\n' }
    expect(listOf(changeIn(namedBefore(context, one), {}).said).slice(0, 4)).toEqual([
      'By hand, after this, in this order:',
      '  - Rename what is named with an earlier technical word. Run each line as it stands (1 line):',
      `    git mv 'builtin/ada'\\''s/${FORMS_BEFORE.packFile.written}' 'builtin/ada'\\''s/${FORMS_TODAY.packFile.written}'`,
      BUILD_AGAIN,
    ])
  })

  it('names, under those lines, each line of running code that names such a file by its letters, by its path and its line', (context) => {
    expect(listOf(changeIn(namedBefore(context), {}).said)).toEqual([
      'By hand, after this, in this order:',
      expect.stringMatching(/^ {2}- Rename what is named /),
      ...RENAMES.map((line) => `    ${line}`),
      '  - Change the word in the 2 lines of code that name such a file by its letters: src/art/shippedSets.ts:1, src/extend/icons/contract.ts:1.',
      ...byHandSaid(NAME.command, 'there is none', []).slice(1),
    ])
    // One line alone, in a tree that names no file with an earlier word: the item stands first.
    const one = { ...today(), 'src/art/shippedSets.ts': namedWith(FORMS_BEFORE)['src/art/shippedSets.ts'] }
    expect(listOf(changeIn(namedBefore(context, one), {}).said).slice(0, 3)).toEqual([
      'By hand, after this, in this order:',
      '  - Change the word in the 1 line of code that names such a file by its letters: src/art/shippedSets.ts:1.',
      BUILD_AGAIN,
    ])
  })

  it('lists neither once the files are renamed as its lines say and the word is turned in the lines that it names: a second run says the list of a tree that never held them, and nothing fails', (context) => {
    const folder = namedBefore(context)
    // Each line is run in a shell as the command printed it.
    for (const line of changeIn(folder, {}).said.filter((line) => line.startsWith('    git mv '))) expect(spawnSync(line, { cwd: folder, shell: true }).status, line).toBe(0)
    const renamed = { ...today(), ...namedWith(FORMS_TODAY) }
    for (const path of ['src/art/shippedSets.ts', 'src/extend/icons/contract.ts']) writeFileSync(join(folder, path), renamed[path])
    const again = ['No copy says an earlier name in a shape that this command turns: nothing is changed.', ...closingSaidOfOneName('this run turned none; the run that changed the name named them')]
    expect(changeIn(folder, {})).toEqual({ writes: new Map(), said: again, stopped: false })
    expect(treeIn(folder)).toMatchObject(renamed)
    expect(trackedFiles(folder)).toEqual(Object.keys({ ...renamed, ...KEEP_THEIR_NAMES }).sort())
  })

  it('changes no byte of a person’s own drawing under diagrams/ and counts no place in it, whatever its text spells; the same text in a file outside that folder is failed by the guard and turned', () => {
    // A link to a drawing of the earlier ending, and the name inside a longer word: no shape that the guard knows.
    const drawing = `{ "nodes": [{ "label": "${NAME.display}s", "file": "billing${FORMS_BEFORE.drawing.written}" }] }\n`
    const own = `diagrams/checkout${FORMS_BEFORE.drawing.written}`
    const folder = planted({ ...spelledBefore(), [own]: drawing })
    const { writes, said, stopped } = changeIn(folder, {})
    expect({ written: [...writes.keys()].sort(), said, stopped }).toEqual({ written: HOME_FILES, said: [techSaid(3), ...closingSaidOfOneName('there is none')], stopped: false })
    expect(readFileSync(join(folder, own), 'utf8')).toBe(drawing)
    // The same text beside it, outside the folder: the command stops for the name, and with `though` it turns the ending and says that the guard fails.
    const outside = planted({ ...spelledBefore(), [own]: drawing, 'docs/checkout.json': drawing })
    expect(changeIn(outside, {})).toMatchObject({ stopped: true, said: [expect.stringMatching(/^This change would leave 1 place of the name /), `  docs/checkout.json:1  ${SHAPELESS}`, `Nothing is written. Go ${THOUGH_SAID}`] })
    const though = changeIn(outside, { though: true })
    expect([...though.writes.keys()].sort()).toEqual(['docs/checkout.json', ...HOME_FILES])
    expect(though.guardFails).toBe(true)
    expect(readFileSync(join(outside, 'docs/checkout.json'), 'utf8')).toBe(drawing.replace(FORMS_BEFORE.drawing.written, FORMS_TODAY.drawing.written))
    expect(readFileSync(join(outside, own), 'utf8')).toBe(drawing)
  })

  it('reads the technical words of the tree that it is given, not of this checkout', () => {
    // The tree declares this checkout's two words the other way round: what this checkout writes is an earlier spelling there.
    const other = withTechnicalWords(DECLARATION, { word: WORD_BEFORE, earlier: [TECH_WORDS.word], notYet: [] })
    const folder = planted(madeTree(NAME, NAME, other, TECH_WORDS.word))
    expect(changeIn(folder, {}).said[0]).toBe(techSaid(3))
    expect(treeIn(folder)).toEqual(madeTree(NAME, NAME, other))
  })
})

describe('the command that changes the name, where it is given a new technical word', () => {
  /** Two made-up technical words, of which the made tree holds no letter, and the forms of the first. */
  const [NEW_WORD, NEXT_WORD] = ['kit', 'quib']
  const FORMS_NEW = techForms({ word: NEW_WORD, earlier: [], notYet: [] })

  /** The technical words of the made tree as a change to the new word leaves them: today's word is the newest of the earlier ones. */
  const WORDS_AFTER = { ...TECH_WORDS, word: NEW_WORD, earlier: [TECH_WORDS.word, ...TECH_WORDS.earlier] }

  /** The made tree as it must stand after that change: its declaration says those words, each copy of a shape that follows says the new word, and what is kept stays. */
  const reworded = () => madeTree(NAME, NAME, withTechnicalWords(DECLARATION, WORDS_AFTER))

  /** Words as a sentence lists them. */
  const inWords = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)

  /** What the command says of the new word: its line, and under it the forms that wait, where the declaration names one. */
  const WORD_SAID = [
    `The technical word is \`${NEW_WORD}\` now; \`${TECH_WORDS.word}\` stays in src/name.mjs as an earlier word, and what was made with it is still read.`,
    ...(TECH_WORDS.notYet.length === 0 ? [] : [`These forms are still written with \`${TECH_WORDS.notYetWord}\`: ${inWords(TECH_WORDS.notYet)} (\`notYet\` in src/name.mjs).`]),
  ]

  /** What a run says where it turned nothing, behind its first lines. */
  const NOTHING_TURNED = ['No copy says an earlier name in a shape that this command turns: nothing is changed.', ...closingSaidOfOneName('this run turned none; the run that changed the name named them')]

  it('writes the technical word with --word: the declaration says the new word, today’s as the first of the earlier ones, the keys of notYet as they stood and the word that those forms are written with; every copy says the new word, and what is kept stays', () => {
    const folder = planted(today())
    const { writes, stopped } = changeIn(folder, { word: NEW_WORD })
    expect({ written: [...writes.keys()].sort(), stopped }).toEqual({ written: [...HOME_FILES, 'src/name.mjs'], stopped: false })
    expect(treeIn(folder)).toEqual(reworded())
    expect(declaredIn(treeIn(folder)['src/name.mjs']).tech).toMatchObject({ word: NEW_WORD, earlier: [TECH_WORDS.word, ...TECH_WORDS.earlier], notYet: TECH_WORDS.notYet })
  })

  it('leaves a form that waits written as it was: the health’s name and the word of a mark are after the change what they were before it', () => {
    // Two forms wait in this tree, whatever this checkout's own declaration lists.
    const folder = planted(madeTree(NAME, NAME, withTechnicalWords(DECLARATION, { ...TECH_WORDS, notYet: ['healthName', 'fileMark'], notYetWord: WORD_BEFORE })))
    const forms = () => techForms(declaredIn(treeIn(folder)['src/name.mjs']).tech)
    const waiting = ({ healthName, fileMark }: TechForms) => [healthName.written, fileMark.written]
    const before = waiting(forms())
    expect(before).toEqual([FORMS_BEFORE.healthName.written, FORMS_BEFORE.fileMark.written])
    changeIn(folder, { word: NEW_WORD })
    expect(waiting(forms())).toEqual(before)
    // A second new word leaves them too: the declaration names the word that they are written with.
    changeIn(folder, { word: NEXT_WORD })
    expect(waiting(forms())).toEqual(before)
    const words = [NEXT_WORD, NEW_WORD, TECH_WORDS.word, ...TECH_WORDS.earlier]
    expect(forms()).toMatchObject({ word: NEXT_WORD, earlier: words.slice(1), notYetWord: WORD_BEFORE, healthName: { read: words }, homeFolder: { written: `${NEXT_WORD}-diagrams` } })
  })

  it('says the word’s two lines and the count by shape, and writes nothing with --dry', () => {
    const folder = planted(today())
    const { said, stopped } = changeIn(folder, { word: NEW_WORD, dry: true })
    expect({ said, stopped }).toEqual({ said: [...WORD_SAID, techSaid(3), ...closingSaidOfOneName('there is none')], stopped: false })
    expect(treeIn(folder)).toEqual(today())
  })

  it('turns the spellings of every earlier word at once: a copy that still spells the word before today’s and a copy of today’s both say the new word', () => {
    // The test still says the word before today's; the page and the comment say today's.
    const folder = planted({ ...today(), 'src/home.test.ts': spelledBefore()['src/home.test.ts'] })
    expect(changeIn(folder, { word: NEW_WORD }).said).toEqual([...WORD_SAID, techSaid(3), ...closingSaidOfOneName('there is none')])
    expect(treeIn(folder)).toEqual(reworded())
  })

  it('changes the name and the technical word in one run, and says both', () => {
    const folder = planted(today())
    const { said } = changeIn(folder, { to: SHORT, word: NEW_WORD })
    expect(said.slice(said.findIndex((line) => line.startsWith('The name is ')))).toEqual([
      `The name is Orb now (its article "an", its command \`orb\`); ${NAME.display} stays in src/name.mjs as an earlier name.`,
      `In 12 files: the display name 8 times (its article ${NAME.article === SHORT.article ? 0 : 3} times), the command 6 times, 5 lines of package.json and package-lock.json, and 1 link to headings whose anchors changed.`,
      ...WORD_SAID,
      techSaid(3),
      ...closingSaid('orb', 'there is none'),
    ])
    expect(treeIn(folder)).toEqual(madeTree(nameForms(SHORT), NAME, declarationWith(withTechnicalWords(DECLARATION, WORDS_AFTER), SHORT, [TODAY])))
  })

  it('says that the word is today’s already and goes on as with no word: a second run of the same line changes nothing and says the list again', () => {
    const folder = planted(today())
    changeIn(folder, { word: NEW_WORD })
    expect(changeIn(folder, { word: NEW_WORD })).toEqual({ writes: new Map(), said: [`The technical word is \`${NEW_WORD}\` already.`, ...NOTHING_TURNED], stopped: false })
    expect(treeIn(folder)).toEqual(reworded())
  })

  it('stops, with though and with dry too, and writes nothing, before an earlier technical word and before a word that is the command of an earlier name', () => {
    const tree = today()
    const folder = planted(tree)
    const earlierWord = `\`${WORD_BEFORE}\` is an earlier technical word of src/name.mjs: this command sets a new word and does not go back to an earlier one. Nothing is written.`
    // A tree that was Orb's before: that command is no technical word of the tree, and today's name has another.
    const wasOrbs = madeTree(NAME, NAME, declarationWith(DECLARATION, TODAY, [SHORT]))
    const other = planted(wasOrbs)
    const earlierCommand = `\`${SHORT.command}\` is the command of ${SHORT.display}, an earlier name of src/name.mjs: the guard reads that word by itself as the earlier name. Nothing is written.`
    for (const asked of [{}, { though: true }, { dry: true }]) {
      expect(changeIn(folder, { word: WORD_BEFORE, ...asked })).toEqual({ writes: new Map(), said: [earlierWord], stopped: true })
      expect(changeIn(other, { word: SHORT.command, ...asked })).toEqual({ writes: new Map(), said: [earlierCommand], stopped: true })
    }
    expect([treeIn(folder), treeIn(other)]).toEqual([tree, wasOrbs])
  })

  it('refuses a word that is no technical word, as the declaration does, and writes nothing', () => {
    const folder = planted(today())
    expect(() => changeIn(folder, { word: 'Two-Words' })).toThrow('"Two-Words" is no technical word: such a word is small letters and digits, with a letter first, so that a variable, a scheme and a property can hold it.')
    expect(treeIn(folder)).toEqual(today())
  })

  it('after a change of the word it lists every file that is named with the word that was left and every line that names one; once its lines are run and the word is turned in the lines that it names, a second run lists none and nothing fails', (context) => {
    const folder = asCheckout(context, { ...today(), ...namedWith(FORMS_TODAY), ...KEEP_THEIR_NAMES })
    const { said } = changeIn(folder, { word: NEW_WORD })
    expect(listOf(said).slice(0, 7)).toEqual([
      'By hand, after this, in this order:',
      '  - Rename what is named with an earlier technical word. Run each line as it stands (4 lines):',
      ...renamesOf(FORMS_TODAY, FORMS_NEW).map((line) => `    ${line}`),
      '  - Change the word in the 2 lines of code that name such a file by its letters: src/art/shippedSets.ts:1, src/extend/icons/contract.ts:1.',
    ])
    // The day's hand: each line is run in a shell as the command printed it, and the word is turned in the two lines of code.
    for (const line of said.filter((line) => line.startsWith('    git mv '))) expect(spawnSync(line, { cwd: folder, shell: true }).status, line).toBe(0)
    const renamed = { ...reworded(), ...namedWith(FORMS_NEW) }
    for (const path of ['src/art/shippedSets.ts', 'src/extend/icons/contract.ts']) writeFileSync(join(folder, path), renamed[path])
    expect(changeIn(folder, {})).toEqual({ writes: new Map(), said: NOTHING_TURNED, stopped: false })
    expect(treeIn(folder)).toMatchObject(renamed)
    expect(trackedFiles(folder)).toEqual(Object.keys({ ...renamed, ...KEEP_THEIR_NAMES }).sort())
  })

  it('carries the rows of the list of bare words to the path that its line gives their file: once the folder is renamed no row is asked for', (context) => {
    // A page under the skill's folder says the command between backticks in the guide's own line, so that the guide's row, under the page's path, rules it.
    const [base, list] = [today(), 'scripts/name-bare-words.tsv']
    const pageUnder = ({ skill }: TechForms) => `skills/${skill.written}/SKILL.md`
    const line = base['docs/guide.md'].split('\n').find((one) => one.includes(`\`${NAME.command}\` command`))
    const rows = base[list].split('\n').filter((row) => row !== '')
    const rowUnder = (forms: TechForms) => rows.find((row) => row.startsWith('docs/guide.md\tthe command\t'))?.replace('docs/guide.md', pageUnder(forms))
    const listWith = (forms: TechForms) => [...rows, rowUnder(forms)].sort().map((row) => `${row}\n`).join('')
    const folder = asCheckout(context, { ...base, [pageUnder(FORMS_TODAY)]: `---\nname: ${FORMS_TODAY.skill.written}\n---\n\n${line}\n`, [list]: listWith(FORMS_TODAY) })
    const { said, writes } = changeIn(folder, { word: NEW_WORD })
    expect(writes.get(list)).toBe(listWith(FORMS_NEW))
    expect(listOf(said).slice(1, 3)).toEqual(['  - Rename what is named with an earlier technical word. Run each line as it stands (1 line):', `    git mv skills/${FORMS_TODAY.skill.written} skills/${FORMS_NEW.skill.written}`])
    expect(spawnSync('git', ['mv', `skills/${FORMS_TODAY.skill.written}`, `skills/${FORMS_NEW.skill.written}`], { cwd: folder }).status).toBe(0)
    expect(changeIn(folder, {})).toEqual({ writes: new Map(), said: NOTHING_TURNED, stopped: false })
    expect(treeIn(folder)).toEqual({ ...reworded(), [pageUnder(FORMS_NEW)]: `---\nname: ${FORMS_NEW.skill.written}\n---\n\n${line}\n`, [list]: listWith(FORMS_NEW) })
  })
})

describe('the command that changes the name, on this checkout', () => {
  const writer = (...asked: string[]) => spawnSync(process.execPath, [WRITER, ...asked], { encoding: 'utf8' })

  it('turns nothing while the copies say what the declaration says', () => {
    const { status, stdout } = writer('--dry')
    expect(status).toBe(0)
    // After a change of the name the run goes on to say what is left and the list by hand: its first line is held.
    expect(stdout).toMatch(/^name: --dry: nothing is written\. What the command would do:\n[^\n]*(?:there is nothing to turn|nothing is changed)\.\n/)
  })

  it('ends with a failure, and says the guard’s count last, where a dry run goes past the stop for letters that stand in the tree', () => {
    // "format" is a word of this tree, whatever the name: the guard would read its first five letters as the name.
    const { status, stdout } = writer('--to', 'Forma', '--command', 'forma', '--article', 'a', '--though', '--dry')
    expect(status).toBe(1)
    expect(stdout).toMatch(/\nOnce this change is written the guard fails in [\d,]+ places of the name in the tree's texts, the first at [^ ]+:\d+ \(.*\)\. (?:Before them it names [\d,]+ lines? of the declaration's own files, where a sentence spells a name in letters: [^ ]+:\d+(?:, [^ ]+:\d+)*\. )?Take the change back \(git\), or cure the places that `npm run guard` names: the command ends with a failure, so that this is seen today\.\n$/)
  })

  it('answers `--help` with what it takes, and ends well', () => {
    expect(writer('--help')).toMatchObject({ status: 0, stderr: '', stdout: expect.stringMatching(/^name: it changes the product's name\. It takes `--to /) })
  })

  it('refuses a word that is given twice, and an option where a word belongs', () => {
    expect(writer('--to', 'Orb', '--to', 'Kit', '--command', 'orb', '--article', 'an', '--dry')).toMatchObject({ status: 1, stdout: '', stderr: expect.stringMatching(/^name: `--to` is given twice\. It takes /) })
    expect(writer('--to', '--dry', '--command', 'orb', '--article', 'an')).toMatchObject({ status: 1, stdout: '', stderr: expect.stringMatching(/^name: `--to` is followed by `--dry`, an option and no word for it\. It takes /) })
  })

  it('takes --word beside the name’s three words and alone, and refuses it twice and without a word', () => {
    // Today's own words: nothing new is asked of this checkout.
    const already = `The technical word is \`${TECH.word}\` already.\n`
    expect(writer('--word', TECH.word, '--dry')).toMatchObject({ status: 0, stderr: '', stdout: expect.stringContaining(`What the command would do:\n${already}`) })
    expect(writer('--to', NAME.display, '--command', NAME.command, '--article', NAME.article, '--word', TECH.word, '--dry')).toMatchObject({ status: 0, stderr: '', stdout: expect.stringContaining(`its command \`${NAME.command}\`).\n${already}`) })
    expect(writer('--word', 'kit', '--word', 'quib', '--dry')).toMatchObject({ status: 1, stdout: '', stderr: expect.stringMatching(/^name: `--word` is given twice\. It takes /) })
    expect(writer('--word')).toMatchObject({ status: 1, stdout: '', stderr: expect.stringMatching(/^name: It takes `--to /) })
    expect(writer('--dry', '--word', '--though')).toMatchObject({ status: 1, stdout: '', stderr: expect.stringMatching(/^name: `--word` is followed by `--though`, an option and no word for it\. It takes /) })
  })

  it('a dry run with a new word ends well on this checkout: it would rename every pack’s small file, every example of an extension and the skill’s folder, and names the two globs and the two imports', (context) => {
    // The word is made here of today's own, each letter thirteen letters on: no file of the checkout holds its letters, and it is never today's word.
    const next = techForms({ word: TECH.word.replace(/[a-z]/g, (letter) => String.fromCharCode(((letter.charCodeAt(0) - 84) % 26) + 97)), earlier: [], notYet: [] })
    const named = (trackedFiles(ROOT) ?? context.skip('this folder is no checkout')).filter((path) => !path.startsWith('diagrams/'))
    const { status, stdout } = writer('--word', next.word, '--dry')
    expect(status).toBe(0)
    const lines = stdout.split('\n')
    // One line for the skill's folder, whatever it holds, and one for each file that is named as a pack's small file or ends as an extension's does.
    const renamesOf = (key: 'packFile' | 'extension', files: string[]) => files.map((path) => `    git mv ${path} ${path.slice(0, -TECH[key].written.length)}${next[key].written}`)
    const renames = [
      `    git mv skills/${TECH.skill.written} skills/${next.skill.written}`,
      ...renamesOf('packFile', named.filter((path) => path.endsWith(`/${TECH.packFile.written}`))),
      ...renamesOf('extension', named.filter((path) => path.endsWith(TECH.extension.written))),
    ]
    expect(lines.filter((line) => line.startsWith('    git mv ')).sort()).toEqual(renames.sort())
    expect(lines).toContain(`  - Rename what is named with an earlier technical word. Run each line as it stands (${renames.length} lines):`)
    const byLetters = lines.find((line) => line.startsWith('  - Change the word in the 4 lines of code that name such a file by its letters: '))
    for (const file of ['src/art/shippedSets.ts', 'src/packs/shipped.ts', 'src/extend/icons/contract.ts', 'src/extend/rule/contract.ts']) expect(byLetters).toContain(` ${file}:`)
  })

  it('fails on an option that it does not have, and on a new name of fewer than three words', () => {
    expect(writer('--write')).toMatchObject({ status: 1, stdout: '', stderr: expect.stringMatching(/^name: It takes `--to /) })
    expect(writer('--to', 'Orb', '--dry')).toMatchObject({ status: 1, stdout: '', stderr: expect.stringMatching(/^name: A new name is three words\. /) })
  })

  it('reads the table of this checkout as the tests import it: every row’s typing, state and rule', () => {
    expect(typedRowsIn(ROOT)).toEqual({ rows: FIRST_ROWS.map(({ typed, state, rule }) => ({ typed, state, rule })) })
  })

  it('names a row by the title that src/commands/palette/firstRows.test.ts gives it, and the one row of src/commands/palette/cfnTypeRows.test.ts that types the whole table by its own', () => {
    expect(readFileSync(join(ROOT, TYPED_ROWS.test), 'utf8')).toContain(`it.each(FIRST_ROWS)('${TYPED_ROWS.title}'`)
    expect(readFileSync(join(ROOT, WHOLE_TABLE_ROW.test), 'utf8')).toContain(`it('${WHOLE_TABLE_ROW.title}'`)
  })
})
