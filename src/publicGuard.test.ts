import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi, type TestContext } from 'vitest'
import { anchorsOf } from '../scripts/name-guard.mjs'
import { itByTheClock, quickestOf } from './testing/time'
import {
  addedLines,
  ALLOWED_SENTENCES,
  buildersNotes,
  HISTORY,
  isHistory,
  isNotPublished,
  isPublishedTest,
  linkedFiles,
  namedByATest,
  NOT_PUBLISHED,
  privateLooking,
  PUBLISHED_ELSEWHERE,
  refusals,
  sentencesOfAKind,
  TESTS_THAT_MAY_NAME,
  textBytes,
  walkAdded,
  walkTracked,
  whatWasRead,
  type NotWalked,
  type PageRules,
  type Walked,
} from '../scripts/public-guard.mjs'

// The guard reads this file too, so no sample stands here whole: each is put together from parts in memory.
const joined = (...parts: string[]) => parts.join('')

const SAMPLES: [kind: string, sample: string][] = [
  ['a home folder', joined('/home', '/grace', '/notes.txt')],
  ['a 12-digit number', joined('arn:aws:iam::', '9876'.repeat(3), ':role/deploy')],
  ['an email address', joined('grace', '@', 'hopper.dev')],
  ['a key or a token', joined('AK', 'IA', 'Q7'.repeat(8))],
  ['an S3 bucket', joined('s3', '://', 'team-backups-eu/2026')],
]

const KEYS_AND_TOKENS = [
  joined('AS', 'IA', 'Q7'.repeat(8)),
  joined('-----BEGIN RSA ', 'PRIVATE KEY-----'),
  joined('gh', 'p_', 'a1'.repeat(18)),
  joined('github', '_pat_', 'a1_'.repeat(8)),
  joined('sk', '-ant-', 'api03-a1b2c3'),
  joined('xo', 'xb-', '1234-5678-abcd'),
  joined('AI', 'za', 'a1B2-'.repeat(7)),
  joined('np', 'm_', 'a1B2'.repeat(9)),
  joined('ey', 'JhbGciOiJIUzI1NiJ9', '.ey', 'JzdWIiOiIxIn0.c2ln'),
]

// The notes of the project's builders, in parts too: the lines that a landing adds are read for them.
const NOTES: [kind: string, samples: string[]][] = [
  ['a ruling by its number', [joined('(ruling ', '1234)'), joined('the rulings ', '919, 940'), joined('Ruling #', '7 says so')]],
  ['a builder by a number', [joined('laid by M', '123 on Friday'), joined('(M', '92)'), joined('M', '4567’s cure')]],
  ['a work seat by its name', [joined('owner', '-agent-fixes'), joined('the seat owner', '-custom-shapes-drop asked')]],
  ['a checkpoint by its number', [joined('since checkpoint ', '97'), joined('Checkpoint ', '280: a new command'), joined('checkpoints ', '104 and 105')]],
  ['a file of the scratch folder', [joined('see tm', 'p/lead/out/main-now.txt'), joined('(tm', 'p/owner-notes/x1/wt)')]],
  [
    'the owner’s words or their date',
    [
      joined('the', ' owner, 26 November'),
      joined('(the', ' owner, 18:47 on 23 November)'),
      joined('the', ' owner: "make the work happen"'),
      joined('The', ' owner wrote “think of a watch window”'),
      joined('the', ' owner’s message of 5 December'),
    ],
  ],
]

/** One sentence of each of the four kinds that a page does not hold, with the kind as the guard names it. */
const SENTENCES: [kind: string, sample: string][] = [
  ['a page that speaks of itself', 'This page says how the server starts.'],
  ['the writers of the page', 'Nobody has tried it on a Mac.'],
  ['how a thing came to be, and the builders', 'The server starts as before.'],
  ['a promise or a denial', 'A second window is not built yet.'],
]

/** What a made checkout's pages are held to, unless its case says more: no sentence stays. */
const NO_RULES: PageRules = { allowed: [] }

const kindsIn = (text: string) => privateLooking(text).map((found) => found.kind)

/** Git in a folder, as a made-up person, with nobody's hooks and no signing. */
const gitIn = (folder: string) => (...command: string[]) =>
  execFileSync('git', ['-c', 'user.name=Ada', '-c', 'user.email=ada@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...command], { cwd: folder, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()

/** A new, empty folder that goes when the case ends. */
const emptyFolder = (context: TestContext) => {
  const folder = mkdtempSync(join(tmpdir(), 'public-guard-'))
  context.onTestFinished(() => rmSync(folder, { recursive: true }))
  return folder
}

/** What the guard read in a made checkout that tracks these files, each with its text, and holds its pages to these rules. */
const walkOf = (context: TestContext, files: Record<string, string>, rules: Partial<PageRules> = {}): Walked => {
  const folder = emptyFolder(context)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), text)
  }
  const git = gitIn(folder)
  git('init', '-q')
  git('add', '-A')
  const walked = walkTracked(folder, { ...NO_RULES, ...rules })
  if ('skipped' in walked) throw new Error(walked.skipped)
  return walked
}

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** The folder of the list of what is not published: an entry that ends in "/" stands for every file under it. */
const [FOLDER] = NOT_PUBLISHED.filter((entry) => entry.endsWith('/'))

/** A folder that is published elsewhere, and a file that is. */
const [ELSEWHERE] = PUBLISHED_ELSEWHERE.filter((entry) => entry.endsWith('/'))
const [ELSEWHERE_FILE] = PUBLISHED_ELSEWHERE.filter((entry) => !entry.endsWith('/'))

/** A path and every folder above it, as git names them. */
const withFolders = (path: string) => path.split('/').map((_, depth, parts) => parts.slice(0, depth + 1).join('/'))

describe('the guard of what a public repository may hold', () => {
  it.each(SAMPLES)('refuses %s, and says the line it is on', (kind, sample) => {
    expect(privateLooking(`# Notes\nsee ${sample} for more\n`)).toEqual([{ kind, line: 2, instead: expect.any(String) }])
  })

  it.each(KEYS_AND_TOKENS)('refuses the shape of a key or a token (%#)', (sample) => {
    expect(kindsIn(`const value = '${sample}'`)).toEqual(['a key or a token'])
  })

  it('refuses a home folder on macOS and on Windows as on Linux', () => {
    expect(kindsIn(joined('/Users', '/grace', '/x'))).toEqual(['a home folder'])
    expect(kindsIn(joined('C:', '\\Users', '\\grace', '\\x'))).toEqual(['a home folder'])
    expect(kindsIn(joined('"C:', '\\\\Users', '\\\\grace', '\\\\x"'))).toEqual(['a home folder'])
  })

  it('finds every private-looking thing of a text, in the order of its lines', () => {
    const text = [SAMPLES[2][1], 'a plain line', `${SAMPLES[0][1]} and ${SAMPLES[4][1]}`].join('\n')
    expect(privateLooking(text).map(({ kind, line }) => [kind, line])).toEqual([
      ['an email address', 1],
      ['a home folder', 3],
      ['an S3 bucket', 3],
    ])
  })

  it('looks for each line break once, however many places a line holds', () => {
    const asked = vi.spyOn(String.prototype, 'indexOf')
    const places = privateLooking(`${`${SAMPLES[2][1]} `.repeat(1000)}\n${SAMPLES[2][1]}`)
    const forLineBreaks = asked.mock.calls.filter(([sought]) => sought === '\n').length
    asked.mockRestore()
    expect(places.map((place) => place.line)).toEqual([...Array<number>(1000).fill(1), 2])
    expect(forLineBreaks).toBeLessThanOrEqual(2)
  })

  it('lets the made-up people of tests and docs pass', () => {
    expect(privateLooking('/home/ada/superglass, /Users/you/drawings, C:\\Users\\someone\\x and "C:\\\\Users\\\\Ada"')).toEqual([])
  })

  it('reads a home folder only where a path begins', () => {
    expect(privateLooking('/srv/scratch/home/code and https://shop.example/home/page and /home/<name>/x')).toEqual([])
  })

  it("lets AWS's two documented example accounts pass", () => {
    expect(privateLooking('arn:aws:iam::111122223333:role/x and 123456789012.dkr.ecr.eu-west-1.amazonaws.com')).toEqual([])
  })

  it('reads twelve digits only where they stand alone: not in a longer number, a decimal or a checksum', () => {
    const twelve = '4'.repeat(12)
    expect(privateLooking(`${twelve}5 and 0.${twelve} and sha256 ${'a'.repeat(10)}${twelve}${'b'.repeat(10)}`)).toEqual([])
    expect(kindsIn(`bucket-${twelve}-eu`)).toEqual(['a 12-digit number'])
  })

  it('takes twelve digits inside a checksum of sixteen digits of base sixteen for no account', () => {
    expect(privateLooking(`aws-bedrock-guardrails 5efb${'4'.repeat(12)}`)).toEqual([])
  })

  it('still finds an account between the colons of an ARN, beside a checksum', () => {
    expect(kindsIn(`${'c'.repeat(16)} ${SAMPLES[1][1]}`)).toEqual(['a 12-digit number'])
  })

  it('lets a mailbox on an example host pass', () => {
    expect(privateLooking('ada@example.com, bob@mail.example.org and eve@evil.example')).toEqual([])
    expect(kindsIn(joined('ada', '@', 'example.com.evil.dev'))).toEqual(['an email address'])
  })

  it('takes the `git` that every forge signs in as for no mailbox', () => {
    expect(privateLooking('git clone git@github.com:acme/icons.git, or ssh://git@github.com/acme/icons.git')).toEqual([])
    expect(kindsIn(joined('le', 'git@', 'hopper.dev'))).toEqual(['an email address'])
  })

  it('takes a made-up person who is the user of an address for no mailbox', () => {
    expect(privateLooking('https://me@github.com/acme/icons and https://someone:secret@github.com/acme/icons')).toEqual([])
    expect(kindsIn(joined('https://', 'grace@', 'hopper.dev/acme/icons'))).toEqual(['an email address'])
    expect(kindsIn(joined('write to me', '@', 'hopper.dev'))).toEqual(['an email address'])
  })

  it('takes a tag after the last part of a path for no mailbox', () => {
    expect(privateLooking('acme/icons@v1.lock')).toEqual([])
    expect(kindsIn(joined('acme/grace@', 'hopper.dev'))).toEqual(['an email address'])
  })

  it('lets a placeholder and an example bucket pass', () => {
    expect(privateLooking('s3://<your bucket>/key, s3://amzn-s3-demo-bucket/key and s3://example-bucket')).toEqual([])
  })

  it('names the place and what to write in its stead, and never repeats the value', () => {
    const [kind, sample] = SAMPLES[3]
    const lines = refusals('docs/notes.md', `one\ntwo ${sample}\n`)
    expect(lines).toEqual([expect.stringMatching(new RegExp(`^docs/notes\\.md:2 {2}${kind}: `))])
    expect(lines.join('\n')).not.toContain(sample)
  })

  it('says nothing of a text that holds nothing private', () => {
    expect(refusals('README.md', 'Draw software architecture, then walk around it in 3D.\n')).toEqual([])
  })

  // A tracked file may be one line of megabytes. Each of these lines threw, or took minutes, until every shape read a line once.
  const LONG = 8_000_000
  it.each<[what: string, line: () => string, kinds: string[]]>([
    ['eight million letters', () => 'a'.repeat(LONG), []],
    ['a host of four million labels', () => `x@${'a.'.repeat(LONG / 2)}`, []],
    ['a key and eight million letters after it', () => joined('xo', 'xb-', 'z'.repeat(LONG)), ['a key or a token']],
    ['a signed web token whose first part is eight million letters', () => joined('ey', 'J', 'z'.repeat(LONG), '.ey', 'J'), ['a key or a token']],
    ['the head of a signed web token, a hundred thousand times', () => joined('ey', 'J').repeat(100_000), []],
  ])('reads a long line once: %s', (_what, line, kinds) => {
    expect(kindsIn(line())).toEqual(kinds)
  })
})

describe('the guard on the files that git tracks', () => {
  let walk: Walked | NotWalked | undefined

  /** One walk for all the cases: it reads every tracked file, and says once how much. Where there is no checkout to walk, the case is skipped and says why. */
  const walkedOrSkip = (context: TestContext): Walked => {
    if (!walk) {
      walk = walkTracked()
      console.info(`The guard on the files that git tracks: ${'skipped' in walk ? `not walked. ${walk.skipped}` : whatWasRead(walk)}`)
    }
    return 'skipped' in walk ? context.skip(walk.skipped) : walk
  }

  it('finds nothing private-looking in the files that git tracks', (context) => {
    const walked = walkedOrSkip(context)
    expect(walked.refusals).toEqual([])
    // Reading nothing is no pass: the walk read at least the guard and this file.
    expect(walked.read).toEqual(expect.arrayContaining(['scripts/public-guard.mjs', 'src/publicGuard.test.ts']))
    // Nor is holding no page: the README is read.
    expect(walked.read).toContain('README.md')
  })

  it('lists the history first and then what is published elsewhere, reads no file of the history, and names each entry of it only where this checkout tracks it', (context) => {
    const walked = walkedOrSkip(context)
    expect(HISTORY).toEqual(['HANDOVER.md', 'CHANGELOG.md', 'docs/design/'])
    expect(PUBLISHED_ELSEWHERE).toEqual(['examples/extra-shapes/', 'src/extend/packs/extraShapes.test.ts', 'src/extend/packs/extraShapesReadme.test.ts', 'cli/commands/extraShapes.test.ts', 'e2e/extra-shapes.spec.ts'])
    expect(NOT_PUBLISHED).toEqual([...HISTORY, ...PUBLISHED_ELSEWHERE])
    expect(walked.read.filter(isHistory)).toEqual([])
    const named = NOT_PUBLISHED.filter((entry) => whatWasRead(walked).includes(entry))
    expect(named).toEqual(HISTORY.filter((entry) => walked.notPublished.some((path) => path.startsWith(entry))))
  })

  it.each<[path: string, listed: boolean]>([
    ['HANDOVER.md', true],
    ['docs/design/paper.md', true],
    ['docs/design/more/paper.md', true],
    ['docs/design.md', false],
    ['docs/designs/paper.md', false],
    ['more/docs/design/paper.md', false],
    ['docs/HANDOVER.md', false],
    ['HANDOVER.md/paper.md', false],
  ])('takes a file of the list by its whole path, and a folder by every path under it: %s', (path, listed) => {
    expect(isNotPublished(path)).toBe(listed)
  })

  it('does not read a file that is not published where a checkout tracks it, and names it', (context) => {
    const walked = walkOf(context, { 'README.md': 'Draw.\n', [NOT_PUBLISHED[0]]: `${SAMPLES[2][1]}\n` })
    expect(walked).toMatchObject({ read: ['README.md'], refusals: [] })
    expect(whatWasRead(walked)).toBe(`Read 1 of 2 tracked files (6 bytes). Not read: files that are not text, and ${NOT_PUBLISHED[0]}, which is not published.`)
  })

  it('does not read a file under a folder that is not published, and names the folder once', (context) => {
    const walked = walkOf(context, { 'README.md': 'Draw.\n', 'docs/design.md': 'More.\n', [`${FOLDER}one.md`]: `${SAMPLES[2][1]}\n`, [`${FOLDER}more/two.md`]: `${SAMPLES[0][1]}\n` })
    expect(walked).toMatchObject({ read: ['README.md', 'docs/design.md'], refusals: [] })
    expect(whatWasRead(walked)).toBe(`Read 2 of 4 tracked files (12 bytes). Not read: files that are not text, and ${FOLDER}, which is not published.`)
  })

  it('names all that a checkout tracks of the list in one sentence, in the order of the list', (context) => {
    const walked = walkOf(context, { 'README.md': 'Draw.\n', 'CHANGELOG.md': 'Changes.\n', 'HANDOVER.md': 'Notes.\n', 'docs/design/one.md': 'One.\n' })
    expect(whatWasRead(walked)).toBe('Read 1 of 4 tracked files (6 bytes). Not read: files that are not text, and HANDOVER.md, CHANGELOG.md and docs/design/, which are not published.')
  })

  it('reads every text file, and says nothing of what is not published, where a checkout tracks none of it', (context) => {
    const walked = walkOf(context, { 'README.md': 'Draw.\n', 'notes.md': 'More.\n' })
    expect(walked.read).toEqual(['README.md', 'notes.md'])
    expect(whatWasRead(walked)).toBe('Read 2 of 2 tracked files (12 bytes). Not read: files that are not text.')
  })

  it('reads what is published elsewhere where a checkout tracks it, and says nothing of it among what was not read', (context) => {
    const [kind, sample] = SAMPLES[2]
    const walked = walkOf(context, { 'README.md': 'Draw.\n', [`${ELSEWHERE}one/notes.txt`]: `${sample}\n`, [ELSEWHERE_FILE]: 'export {}\n' })
    expect(walked).toMatchObject({ read: ['README.md', `${ELSEWHERE}one/notes.txt`, ELSEWHERE_FILE], notPublished: [] })
    expect(walked.refusals).toEqual([expect.stringContaining(`${ELSEWHERE}one/notes.txt:1  ${kind}: `)])
    expect(whatWasRead(walked)).toMatch(/^Read 3 of 3 tracked files \(\d+ bytes\)\. Not read: files that are not text\.$/)
  })

  it('spells a folder that is published elsewhere in no published file but the guard and this test', (context) => {
    const folders = PUBLISHED_ELSEWHERE.filter((entry) => entry.endsWith('/')).map((entry) => entry.slice(0, -1))
    const mayDeclare = ['scripts/public-guard.mjs', 'src/publicGuard.test.ts']
    const published = walkedOrSkip(context).read.filter((path) => !isNotPublished(path) && !mayDeclare.includes(path))
    const spelled = published.flatMap((path) => {
      const text = textBytes(ROOT, path)?.toString('utf8') ?? ''
      if (!folders.some((folder) => text.includes(folder))) return []
      const lines = text.split('\n').flatMap((line, nth) => (folders.some((folder) => line.includes(folder)) ? [nth + 1] : []))
      return lines.map((line) => `${path}:${line}  spells a folder that this repository does not publish: read files that the test makes up, or files of examples/packs/hello`)
    })
    expect(spelled).toEqual([])
  })

  it('sends the reader of a page to no file that the public repository does not hold', (context) => {
    const published = walkedOrSkip(context).tracked.filter((path) => !isNotPublished(path))
    const held = new Set(published.flatMap(withFolders))
    const linked = published.filter((path) => path.endsWith('.md')).flatMap((page) => linkedFiles(page, readFileSync(join(ROOT, page), 'utf8')).map((file) => ({ page, file })))
    expect(linked.filter(({ file }) => !held.has(file))).toEqual([])
    // Walking no link is no pass: the README names the page that lists the others.
    expect(linked).toContainEqual({ page: 'README.md', file: 'docs/README.md' })
  })

  it('reads a link to a file from its page’s folder, and takes an address and a place on the page itself for none', () => {
    const page = 'See [one](../a.md#part), ![two](pictures/b.png), <img src="c.svg" width="4">, [three](d/), [the site](https://example.com/x.md), [mail](mailto:ada@example.com) and [below](#below).'
    expect(linkedFiles('docs/page.md', page)).toEqual(['a.md', 'docs/pictures/b.png', 'docs/c.svg', 'docs/d'])
  })

  it('walks nothing, and says why, where the folder is no git checkout', (context) => {
    expect(walkTracked(emptyFolder(context))).toEqual({ skipped: 'This folder is not a git checkout, so there are no tracked files to read.' })
  })

  it('fails, rather than pass on nothing, where git names no file of a checkout', (context) => {
    const folder = emptyFolder(context)
    mkdirSync(join(folder, '.git'))
    expect(() => walkTracked(folder)).toThrow('git names no tracked file')
  })

  it.skipIf(process.platform === 'win32')('reads a link as git keeps it, by the path it names, and never the file behind it', (context) => {
    const folder = emptyFolder(context)
    const outside = join(emptyFolder(context), 'notes.txt')
    writeFileSync(outside, SAMPLES[2][1])
    symlinkSync(relative(folder, outside), join(folder, 'to-a-file-outside'))
    symlinkSync(SAMPLES[0][1], join(folder, 'to-nothing'))
    const git = gitIn(folder)
    git('init', '-q')
    git('add', '-A')
    expect(walkTracked(folder, NO_RULES)).toMatchObject({
      read: ['to-a-file-outside', 'to-nothing'],
      refusals: [expect.stringMatching(/^to-nothing:1 {2}a home folder: /)],
    })
  })
})

describe('the guard on what a page says', () => {
  const [[OF_ITSELF, ofItself], [OF_ITS_WRITERS, ofItsWriters]] = SENTENCES
  const everyKind = SENTENCES.map(([, sample]) => sample).join('\n')

  it.each(SENTENCES)('refuses a sentence of the kind “%s”, and says the line it begins on', (kind, sample) => {
    expect(sentencesOfAKind(`# Notes\n\n${sample}\n`)).toEqual([{ kind, line: 3, instead: expect.any(String) }])
  })

  it('finds a sentence over a line break and through the marks of bold and of code', () => {
    const page = 'Draw.\nThis **page**\nsays how, and this `page`   only *lists* them.\n'
    expect(sentencesOfAKind(page).map(({ kind, line }) => [kind, line])).toEqual([
      [OF_ITSELF, 2],
      [OF_ITSELF, 3],
    ])
  })

  it.each(['The diagram is not saved yet.', 'Nothing has run so far.', 'The lead’s next hand-off starts here.', 'Deploy the stack, then draw the cloud.'])(
    'takes a state, a word of the app and what a drawing shows for no sentence of a kind: %s',
    (line) => {
      expect(sentencesOfAKind(line)).toEqual([])
    },
  )

  it('refuses a sentence of a kind in a page that is held: its page, its line, its kind and what to write', (context) => {
    const walked = walkOf(context, { 'README.md': 'Draw.\n', 'docs/guide.md': `# Guide\n\n${ofItself}\n` })
    expect(walked.refusals).toEqual([`docs/guide.md:3  ${OF_ITSELF}: say the thing, or link the heading that says it`])
  })

  it('lets a sentence pass inside the letters of an allowed row, and the same phrase in other letters not', (context) => {
    const page = `The server answers "Kiro may answer: nobody has\ntried it."\n\n${ofItsWriters}\n`
    const allowed = [{ page: 'docs/api.md', kind: OF_ITS_WRITERS, letters: 'may answer: nobody has tried it.' }]
    const walked = walkOf(context, { 'docs/api.md': page, 'docs/other.md': page }, { allowed })
    expect(walked.refusals).toEqual([
      expect.stringMatching(/^docs\/api\.md:4 {2}the writers of the page: /),
      expect.stringMatching(/^docs\/other\.md:1 {2}the writers of the page: /),
      expect.stringMatching(/^docs\/other\.md:4 {2}the writers of the page: /),
    ])
  })

  it('fails for an allowed row that excuses nothing', (context) => {
    const allowed = [{ page: 'README.md', kind: OF_ITSELF, letters: ofItsWriters }]
    const walked = walkOf(context, { 'README.md': `${ofItsWriters}\n` }, { allowed })
    expect(walked.refusals).toEqual([
      expect.stringMatching(/^README\.md:1 {2}the writers of the page: /),
      `README.md  an allowed sentence that excuses nothing, "${ofItsWriters}": take its row out of \`ALLOWED_SENTENCES\` in scripts/public-guard.mjs`,
    ])
  })

  itByTheClock('holds a page of many sentences that no row excuses in the time of its length', (context) => {
    const page = `${ofItsWriters}\n`.repeat(20_000)
    const allowed = [{ page: 'docs/api.md', kind: OF_ITS_WRITERS, letters: `${ofItsWriters.slice(0, -1)}, the server answers.` }]
    const withNoRow = quickestOf(3, () => walkOf(context, { 'docs/api.md': page }))
    const withARow = quickestOf(3, () => walkOf(context, { 'docs/api.md': page }, { allowed }))
    expect(withARow).toBeLessThan(withNoRow * 4)
  })

  it('reads no paper that is not published: a sentence of a kind in one passes', (context) => {
    const walked = walkOf(context, { 'README.md': 'Draw.\n', [`${FOLDER}paper.md`]: `${everyKind}\n` })
    expect(walked).toMatchObject({ read: ['README.md'], refusals: [] })
  })

  it('holds only a file whose name ends in .md to the four kinds: not code, and not a test', (context) => {
    const walked = walkOf(context, { 'README.md': 'Draw.\n', 'docs/notes.txt': everyKind, 'scripts/guard.mjs': everyKind, 'src/guard.test.ts': everyKind })
    expect(walked).toMatchObject({ read: ['README.md', 'docs/notes.txt', 'scripts/guard.mjs', 'src/guard.test.ts'], refusals: [] })
  })
})

describe('the guard on the list of parts at the head of a page', () => {
  /** A page: its title on line 1, the rows of its list from line 3 on, then its headings, each with a line of words under it. */
  const pageOf = (rows: string[], headings: string[]) => ['# Guide', '', ...rows, '', ...headings.flatMap((heading) => [heading, '', 'Draw.', ''])].join('\n')

  /** What the guard refuses in a made checkout whose one page is this. */
  const refusedIn = (context: TestContext, page: string, rules: Partial<PageRules> = {}) => walkOf(context, { 'docs/guide.md': page }, rules).refusals

  const leavesOut = (part: string) => `docs/guide.md  the list of parts at the head of the page leaves out the part "${part}": add its row, in the page's order`

  it('refuses a list that leaves a part out: the page, the part and what to do', (context) => {
    const page = pageOf(['- [Start](#start)', '- [Stop](#stop)'], ['## Start', '## Run', '## Stop'])
    expect(refusedIn(context, page)).toEqual(['docs/guide.md  the list of parts at the head of the page leaves out the part "Run": add its row, in the page\'s order'])
  })

  it.for(['-', '*', '+', '1.', '2)'])('reads a row by each mark of a list: %s', (mark, context) => {
    const page = pageOf([`${mark} [Start](#start)`, `  ${mark} [Run](#run)`], ['## Start', '## Run', '## Stop'])
    expect(refusedIn(context, page)).toEqual([leavesOut('Stop')])
  })

  it('refuses a list in another order than the page’s, at the row that stands too late', (context) => {
    const page = pageOf(['- [Start](#start)', '- [Stop](#stop)', '- [Run](#run)'], ['## Start', '## Run', '## Stop'])
    expect(refusedIn(context, page)).toEqual([
      'docs/guide.md:5  the list of parts at the head of the page names the part "Run" after "Stop", which the page has the other way round: put the rows in the page\'s order',
    ])
  })

  it('refuses a row that names a part a second time', (context) => {
    const page = pageOf(['- [Start](#start)', '- [Run](#run)', '- [Start again](#start)', '- [Stop](#stop)'], ['## Start', '## Run', '## Stop'])
    expect(refusedIn(context, page)).toEqual(['docs/guide.md:5  the list of parts at the head of the page names the part "Start" a second time: take this row out'])
  })

  it('refuses a row that links a heading that the page does not have', (context) => {
    const page = pageOf(['- [Start](#start)', '- [Pause](#pause)', '- [Stop](#stop)'], ['## Start', '## Stop'])
    expect(refusedIn(context, page)).toEqual([
      'docs/guide.md:4  the list of parts at the head of the page links "#pause", and the page has no such heading: link a heading as the page words it, or take the row out',
    ])
  })

  it('lets a list pass that names every part once, in the page’s order', (context) => {
    const page = pageOf(['- [Start](#start)', '- [Run](#run)', '- [Stop](#stop)'], ['## Start', '## Run', '## Stop'])
    expect(refusedIn(context, page)).toEqual([])
  })

  it('holds the headings of two hashes alone: a row may link a deeper heading, and none is asked for one', (context) => {
    const page = pageOf(['- [Start](#start)', '  - [By hand](#by-hand)', '- [Stop](#stop)'], ['## Start', '### By hand', '### By a script', '## Stop'])
    expect(refusedIn(context, page)).toEqual([])
  })

  it.for<[what: string, page: string]>([
    ['a page with no list', '# Guide\n\nDraw.\n\n## Start\n\n## Stop\n'],
    ['a link inside a sentence', '# Guide\n\nTo draw, read [Start](#start).\n\n## Start\n\n## Stop\n'],
    ['an item that begins with other words', '# Guide\n\n- **Start**: [Start](#start)\n\n## Start\n\n## Stop\n'],
    ['an item that links another page', '# Guide\n\n- [Start](other.md#start)\n\n## Start\n\n## Stop\n'],
    ['a list after the first part', '# Guide\n\n## Start\n\n- [Stop](#stop)\n\n## Run\n\n## Stop\n'],
    ['a list inside a block of code', '# Guide\n\n```\n- [Start](#start)\n```\n\n## Start\n\n## Stop\n'],
  ])('reads no list of parts in %s', ([, page], context) => {
    expect(refusedIn(context, page)).toEqual([])
  })

  it('takes no line inside a block of code for a part, whatever marks fence the block', (context) => {
    const code = ['````md', '## An example', '```', '## Its code', '```', '````', '', '~~~', '## A third', '~~~']
    const page = pageOf(['- [Start](#start)'], ['## Start', ...code, '## Stop'])
    expect(refusedIn(context, page)).toEqual([leavesOut('Stop')])
  })

  it('takes a heading’s place through its marks, and a second heading of the same words by its number', (context) => {
    const rows = ['- [The command](#draw-start---port-and-what-it-prints)', '- [The stage](#41-scene-srcscene-the-stage--its-marks)', '- [Examples](#examples)', '- [More examples](#examples-1)']
    const page = pageOf(rows, ['## `draw start --port`, and what it prints', '## 4.1 Scene (`src/scene`): the stage + its marks', '## Examples', '## Examples', '## Stop'])
    expect(refusedIn(context, page)).toEqual([leavesOut('Stop')])
  })

  it('reads a page whose lines end as Windows writes them', (context) => {
    const page = pageOf(['- [Start](#start)'], ['## Start', '## Stop']).replaceAll('\n', '\r\n')
    expect(refusedIn(context, page)).toEqual([leavesOut('Stop')])
  })

  it('makes a heading’s place as the guard of the name makes its anchor', (context) => {
    const headings = ['## A [linked](other.md) word', '## **Bold**, and `code_with_an_underscore`', '   ## Indented, with closing hashes ##', '## Café déjà vu: 100% + more', '## A [linked](other.md) word']
    const rows = anchorsOf(pageOf([], headings)).slice(1).map((anchor) => `- [A part](#${anchor})`)
    expect(refusedIn(context, pageOf(rows, headings))).toEqual([])
  })

  it('takes a line longer than a heading can be for no heading', (context) => {
    const longest = `## ${'a'.repeat(997)}`
    const page = pageOf(['- [Start](#start)'], ['## Start', longest, `${longest}a`])
    expect(refusedIn(context, page)).toEqual([leavesOut('a'.repeat(997))])
  })

  it('searches no long line for a heading: sixty thousand blanks after a hash take under a second', (context) => {
    const page = pageOf(['- [Start](#start)'], ['## Start', `# a${' '.repeat(60_000)}x`])
    expect(quickestOf(3, () => refusedIn(context, page))).toBeLessThan(1000)
  })

  itByTheClock('holds a long list in one pass: sixty thousand rows take under four times what their page takes without them', (context) => {
    const parts = Array.from({ length: 60_000 }, (_, nth) => `## Part ${nth}`)
    const rows = parts.map((_, nth) => `- [A part](#part-${nth})`)
    const unlisted = quickestOf(3, () => refusedIn(context, pageOf([], parts)))
    const listed = quickestOf(3, () => refusedIn(context, pageOf(rows, parts)))
    expect(listed).toBeLessThan(unlisted * 4)
  })
})

describe('the guard on the index of docs/', () => {
  const index = '# The pages\n\n| Page | What it is about |\n| --- | --- |\n| [guide.md](guide.md) | Drawing. |\n'
  const notLinked = (page: string) => `${page}  a page of docs/ that docs/README.md does not link: add its row there, in the table of the people it is for`

  it('refuses a page of docs/ that docs/README.md does not link', (context) => {
    const walked = walkOf(context, { 'README.md': 'Draw.\n', 'docs/README.md': index, 'docs/guide.md': 'Draw.\n', 'docs/more/deep.md': 'Draw more.\n', 'docs/new.md': 'Draw again.\n' })
    expect(walked.refusals).toEqual([notLinked('docs/more/deep.md'), notLinked('docs/new.md')])
  })

  it('takes a page in a folder of docs/ by its link from the index', (context) => {
    const walked = walkOf(context, { 'docs/README.md': `${index}| [more/deep.md](more/deep.md#start) | Drawing more. |\n`, 'docs/guide.md': 'Draw.\n', 'docs/more/deep.md': 'Draw more.\n', 'docs/more/new.md': 'Draw again.\n' })
    expect(walked.refusals).toEqual([notLinked('docs/more/new.md')])
  })

  it('asks no row for docs/README.md itself, for a file of docs/ that is no page, for a page outside docs/ or for what is not published', (context) => {
    const walked = walkOf(context, { 'README.md': 'Draw.\n', 'docs/README.md': index, 'docs/guide.md': 'Draw.\n', 'docs/notes.txt': 'Notes.\n', 'skills/guide.md': 'Draw.\n', [`${FOLDER}paper.md`]: 'A paper.\n' })
    expect(walked).toMatchObject({ read: ['README.md', 'docs/README.md', 'docs/guide.md', 'docs/notes.txt', 'skills/guide.md'], refusals: [] })
  })

  it('holds no index in a checkout that has no docs/README.md', (context) => {
    const walked = walkOf(context, { 'README.md': 'Draw.\n', 'docs/guide.md': 'Draw.\n' })
    expect(walked).toMatchObject({ read: ['README.md', 'docs/guide.md'], refusals: [] })
  })
})

describe('the guard on what is not published', () => {
  const [NOTES, CHANGES] = NOT_PUBLISHED
  const KIND = 'a file or a folder that is not published'
  const refused = (file: string, line: number) => `${file}:${line}  ${KIND}: leave it out, or use one that is published`

  // The guard reads this file too: each path of the list is put into its sample from the list, so none stands here whole.
  it.for<[shape: string, code: string, line: number]>([
    ['import … from', `import paper from '../${FOLDER}paper.md?raw'`, 1],
    ['export … from', `export { rules } from "../${FOLDER}rules.mjs"`, 1],
    ['the line that closes a list of names', `import {\n  one,\n  two,\n} from '../${FOLDER}more/names.ts'`, 4],
    ['import with no name', `import '../${NOTES}'`, 1],
    ['import()', `const changes = await import(\`../${CHANGES}\`)`, 1],
    ['require()', `const paper = require('../${FOLDER}paper.json')`, 1],
  ])('refuses a file that imports what is not published, by its file and its line: %s', ([, code, line], context) => {
    const walked = walkOf(context, { 'src/reads.ts': `export const before = 1\n${code}\n` })
    expect(walked.refusals).toEqual([refused('src/reads.ts', line + 1)])
  })

  it.for<[reader: string, code: string]>([
    ['readFileSync', `const paper = readFileSync(join(ROOT, '${FOLDER}paper.md'), 'utf8')`],
    ['new URL', `const paper = new URL('../${FOLDER}paper.md', import.meta.url)`],
    ['existsSync', `if (existsSync("${NOTES}")) return`],
    ['readdirSync', `for (const paper of readdirSync(\`${FOLDER.slice(0, -1)}\`)) read(paper)`],
    ['fetch', `const changes = await fetch('/${CHANGES}')`],
  ])('refuses a path that is not published on the line of a reader of files, after its bracket: %s', ([, code], context) => {
    const walked = walkOf(context, { 'scripts/reads.mjs': `// Reads.\n${code}\n` })
    expect(walked.refusals).toEqual([refused('scripts/reads.mjs', 2)])
  })

  it('reads a quoted path from its file’s own folder and from the top of the checkout', (context) => {
    const walked = walkOf(context, {
      'docs/reads.mjs': "import './design/paper.md'\nimport 'design/paper.md'\n",
      'src/deep/reads.ts': `import '../../${FOLDER}paper.md'\nimport '${FOLDER}paper.md'\nimport '/${FOLDER}paper.md'\n`,
      // Another file each: a folder of that name beside the file, and a path that climbs out of the checkout.
      'src/passes.ts': `import './design/paper.md'\nimport './${FOLDER}paper.md'\nimport '../../${FOLDER}paper.md'\n`,
    })
    expect(walked.refusals).toEqual([1, 2].map((line) => refused('docs/reads.mjs', line)).concat([1, 2, 3].map((line) => refused('src/deep/reads.ts', line))))
  })

  it('refuses a page that links what is not published, from the page’s folder', (context) => {
    const page = 'Draw.\n\nRead [the paper](design/paper.md#part).\nRead [the papers](design/).\nSee <img src="design/more/picture.svg">.\nRead [more](more.md).\n'
    const walked = walkOf(context, { 'docs/guide.md': page, 'docs/more.md': 'Draw more.\n' })
    expect(walked.refusals).toEqual([3, 4, 5].map((line) => refused('docs/guide.md', line)))
  })

  it.for([`See ${NOTES} first.`, `The file \`${CHANGES}\` lists them.`, `Papers stand under \`${FOLDER}\`.`, `The folder ${FOLDER.slice(0, -1)} holds them.`, `Read ${FOLDER}paper.md, section 2.`, `Open ./${CHANGES}.`])(
    'refuses a page that names what is not published: %s',
    (sentence, context) => {
      const walked = walkOf(context, { 'docs/guide.md': `# Guide\n\n${sentence}\n` })
      expect(walked.refusals).toEqual([refused('docs/guide.md', 3)])
    },
  )

  it.for([
    'The page docs/changelog.md lists what changed.',
    'Read [what changed](changelog.md).',
    'The scaffold writes docs/design.md.',
    'Papers of another folder: docs/designs/ and docs/design-document.md.',
    'A copy stands in more/docs/design/paper.md.',
    'docs/HANDOVER.md is another file, and so is handover.md.',
    `${NOTES}/paper.md is no file of the list.`,
    'The design of the docs is plain.',
  ])('takes another file for none of what is not published: %s', (sentence, context) => {
    const walked = walkOf(context, { 'docs/guide.md': `# Guide\n\n${sentence}\n` })
    expect(walked.refusals).toEqual([])
  })

  it('lets a page that is published elsewhere link and name its own files but not the history, and refuses a published page that links or names them', (context) => {
    const own = `# Packs\n\nRead [one](one/README.md) and the [licence](LICENSE).\nThe file ${ELSEWHERE_FILE} holds ${ELSEWHERE}one.\nSee ${NOTES} too.\n`
    const published = `# Guide\n\nRead [the packs](../${ELSEWHERE}README.md).\nThe packs stand under ${ELSEWHERE}, held by ${ELSEWHERE_FILE}.\n`
    const walked = walkOf(context, { [`${ELSEWHERE}README.md`]: own, [`${ELSEWHERE}one/README.md`]: 'One.\n', [`${ELSEWHERE}LICENSE`]: 'MIT\n', 'docs/guide.md': published })
    expect(walked.refusals).toEqual([refused('docs/guide.md', 3), refused('docs/guide.md', 4), refused(`${ELSEWHERE}README.md`, 5)])
  })

  it('lets a page name what is not published inside the letters of an allowed row, and outside them not', (context) => {
    const page = `Comments name sections of papers under\n\`${FOLDER}\`. Those are working notes.\n\nRead ${FOLDER}paper.md too.\n`
    const allowed = [{ page: 'CONTRIBUTING.md', kind: KIND, letters: `sections of papers under ${FOLDER}.` }]
    const walked = walkOf(context, { 'CONTRIBUTING.md': page, 'README.md': page }, { allowed })
    expect(walked.refusals).toEqual([refused('CONTRIBUTING.md', 4), refused('README.md', 2), refused('README.md', 4)])
  })

  it('fails for an allowed row of that kind that excuses nothing', (context) => {
    const letters = `papers under ${FOLDER}.`
    const walked = walkOf(context, { 'README.md': 'Draw.\n' }, { allowed: [{ page: 'README.md', kind: KIND, letters }] })
    expect(walked.refusals).toEqual([`README.md  an allowed sentence that excuses nothing, "${letters}": take its row out of \`ALLOWED_SENTENCES\` in scripts/public-guard.mjs`])
  })

  it('lets a comment that cites a section of a paper pass, and a quoted path that nothing imports or opens', (context) => {
    const code = [
      `// The lens is one for all views (${FOLDER}spec.md, 5.2).`,
      '/**',
      ` * The run of a part, as ${FOLDER}core.md has it in its section 3: taken from "${FOLDER}core.md".`,
      ' */',
      `describe('the lens (${FOLDER}spec.md, 2.7 and 5.1)', () => {})`,
      `export const NOT_READ = ['${NOTES}', '${CHANGES}', '${FOLDER}']`,
      `writeFileSync(join(folder, '${NOTES}'), 'Notes.')`,
      `const made = { '${FOLDER}paper.md': 'A paper.' }`,
    ]
    const walked = walkOf(context, { 'src/cites.ts': `${code.join('\n')}\n` })
    expect(walked).toMatchObject({ read: ['src/cites.ts'], refusals: [] })
  })

  it('says one line for a place that a page both names and links', (context) => {
    const walked = walkOf(context, { 'README.md': `Draw.\nRead [${FOLDER}paper.md](${FOLDER}paper.md) and ${NOTES}.\n` })
    expect(walked.refusals).toEqual([refused('README.md', 2)])
  })

  it('refuses the same where a checkout tracks what is not published and where it tracks none of it', (context) => {
    const clean = { 'docs/guide.md': 'Draw.\n', 'src/draws.ts': 'export const drawn = 1\n' }
    const faulty = { ...clean, 'README.md': `Draw.\nRead ${NOTES}.\n`, 'src/reads.ts': `import '../${FOLDER}paper.md'\n` }
    const tracked = { [NOTES]: 'Notes.\n', [CHANGES]: 'Changes.\n', [`${FOLDER}paper.md`]: 'A paper.\n' }
    const found = [refused('README.md', 2), refused('src/reads.ts', 1)]
    expect(walkOf(context, faulty).refusals).toEqual(found)
    expect(walkOf(context, { ...faulty, ...tracked }).refusals).toEqual(found)
    expect(walkOf(context, clean).refusals).toEqual([])
    expect(walkOf(context, { ...clean, ...tracked }).refusals).toEqual([])
  })

  it('allows one sentence of this repository to name what is not published: the one of CONTRIBUTING.md', () => {
    expect(ALLOWED_SENTENCES.filter(({ kind }) => kind === KIND).map(({ page }) => page)).toEqual(['CONTRIBUTING.md'])
  })

  // One line of megabytes is read once by each shape, as the private shapes read it.
  it.for<[what: string, file: string, line: () => string]>([
    ['fifty thousand readers and imports', 'src/long.ts', () => `fetch(design); const y = require(z); import('${'a'.repeat(20)}'); `.repeat(50_000)],
    ['a page of fifty thousand names of other files, and their links', 'docs/long.md', () => 'docs/design.md and [more](more.md) and docs/designs/ '.repeat(50_000)],
    ['a test of fifty thousand joined parts and names after them', 'src/long.test.ts', () => "join('docs', 'designs'); join('docs', page); it(`docs/${page}`); ".repeat(50_000)],
  ])('reads a long line once: %s', ([, file, line], context) => {
    expect(walkOf(context, { [file]: line() }).refusals).toEqual([])
  })
})

describe('the guard on what a published test names', () => {
  const [ELSEWHERE_FIRST, ELSEWHERE_REST] = ELSEWHERE.slice(0, -1).split('/')
  const [PAPERS_FIRST, PAPERS_REST] = FOLDER.slice(0, -1).split('/')
  const TEST = 'server/copies.test.ts'
  const refused = (file: string, line: number, entry: string) =>
    `${file}:${line}  a test that names ${entry}, which is not published: read a file that is published, or one that the test makes; a test that asks first whether the path is there, or holds its name as a word of a rule, has a row with its reason in \`TESTS_THAT_MAY_NAME\` of scripts/public-guard.mjs`

  /** A test that copies a pack of the folder that is published elsewhere, and the same behind a question whether the folder is there. */
  const COPIES = `import { cp } from 'node:fs/promises'\nawait cp(join(ROOT, '${ELSEWHERE}bpmn'), folder, { recursive: true })\n`
  const ASKS_FIRST = `const pack = join(ROOT, '${ELSEWHERE}bpmn')\nif (found(pack)) await cp(pack, folder, { recursive: true })\n`

  it('refuses a test that copies a folder that is not published, by its file, its line and the path', (context) => {
    expect(walkOf(context, { [TEST]: COPIES }).refusals).toEqual([refused(TEST, 2, ELSEWHERE)])
  })

  it('passes the same test behind a question whether the folder is there, with its row on the list, and refuses it without the row', (context) => {
    const mayName = [{ test: TEST, why: 'asks whether the folder is there before it copies it' }]
    expect(walkOf(context, { [TEST]: ASKS_FIRST }, { mayName }).refusals).toEqual([])
    expect(walkOf(context, { [TEST]: ASKS_FIRST }).refusals).toEqual([refused(TEST, 1, ELSEWHERE)])
  })

  it('fails for a row of the list that excuses nothing', (context) => {
    const mayName = [{ test: TEST, why: 'asks first' }]
    expect(walkOf(context, { [TEST]: 'export {}\n' }, { mayName }).refusals).toEqual([`${TEST}  a row of \`TESTS_THAT_MAY_NAME\` that excuses nothing: take it out of scripts/public-guard.mjs`])
  })

  it.for<[how: string, code: string, line: number, entry: string]>([
    ['a template with one name in it, and the rest in a table', `const from = (folder) => new URL(\`../${ELSEWHERE_FIRST}/\${folder}\`, import.meta.url)\nconst PACKS = [['packs/hello', 2], ['${ELSEWHERE_REST}/bpmn', 16]]`, 1, ELSEWHERE],
    ['quoted parts that a comma joins', `const pack = join(ROOT, '${ELSEWHERE_FIRST}', '${ELSEWHERE_REST}', 'bpmn')`, 1, ELSEWHERE],
    ['quoted parts that a plus joins', `const pack =\n  ROOT + '/${ELSEWHERE_FIRST}/' + "${ELSEWHERE_REST}/bpmn"`, 2, ELSEWHERE],
    ['a name after a comma, and the rest quoted alone', `const PACKS = ['${ELSEWHERE_REST}']\nconst from = (folder) => join(ROOT, '${ELSEWHERE_FIRST}', folder)`, 2, ELSEWHERE],
    ['a name after a plus', `const paper = '${PAPERS_REST}/paper.md'\nconst text = read('${PAPERS_FIRST}/' + paper)`, 2, FOLDER],
    ['a file of the list in two parts', `const [test] = ['${ELSEWHERE_FILE.slice(ELSEWHERE_FILE.indexOf('/') + 1)}']\nconst text = read(\`${ELSEWHERE_FILE.slice(0, ELSEWHERE_FILE.indexOf('/'))}/\${test}\`)`, 2, ELSEWHERE_FILE],
  ])('refuses a path in parts that a reader joins: %s', ([, code, line, entry], context) => {
    expect(walkOf(context, { 'src/reads.test.ts': `${code}\n` }).refusals).toEqual([refused('src/reads.test.ts', line, entry)])
  })

  it('reads no comment and no title of a case, and refuses the same path in the code under them', (context) => {
    const code = [
      `// The lens is one for all views (${FOLDER}spec.md, 5.2), and ${NOT_PUBLISHED[0]} says why.`,
      '/**',
      ` * The run of a part, as ${FOLDER}core.md has it: 'quoted' there.`,
      ' */',
      `describe('the lens (${FOLDER}spec.md, 2.7 and 5.1)', () => {`,
      `  it.each(ROWS)("reads %s as ${FOLDER}spec.md says", (row) => {})`,
      `  it.skipIf(process.platform === 'win32')(\`keeps ${NOT_PUBLISHED[0]} out\`, () => {})`,
      '  it.for([',
      '    [1, 2],',
      `  ])('holds %i as ${FOLDER}core.md has it', () => {})`,
      `  it('reads the paper', () => expect(read('${FOLDER}spec.md')).toBe('')) // As ${FOLDER}spec.md has it.`,
      '})',
    ]
    expect(walkOf(context, { 'e2e/lens.spec.ts': `${code.join('\n')}\n` }).refusals).toEqual([refused('e2e/lens.spec.ts', 11, FOLDER)])
  })

  it('holds a published test alone: no other file, and no test that is published elsewhere', (context) => {
    const walked = walkOf(context, { 'src/copies.ts': COPIES, 'docs/copies.test.mjs': COPIES, [ELSEWHERE_FILE]: COPIES, [`${ELSEWHERE}bpmn/pack.json`]: '{}\n' })
    expect(walked.refusals).toEqual([])
  })

  it.each<[path: string, held: boolean]>([
    ['src/model/kept.test.ts', true],
    ['src/ui/Bar.test.tsx', true],
    ['e2e/phases.spec.ts', true],
    ['scripts/build.test.mjs', true],
    ['src/testing/time.ts', false],
    ['src/latest.ts', false],
    ['docs/page.test.ts', false],
    [ELSEWHERE_FILE, false],
  ])('takes a file of the folders of code for a published test by its name: %s', (path, held) => {
    expect(isPublishedTest(path)).toBe(held)
  })

  it.for([
    `const pack = join(ROOT, '${ELSEWHERE_FIRST}/packs/hello')`,
    `const from = (folder) => join(ROOT, '${ELSEWHERE_FIRST}', folder)\nconst PACKS = ['packs/hello']`,
    `const page = read(\`${PAPERS_FIRST}/\${name}\`)\nconst NAMES = ['${PAPERS_REST}s/one.md', '${PAPERS_REST}.md']`,
    `const made = join(folder, 'more', '${PAPERS_FIRST}', '${PAPERS_REST}-notes')`,
    `const copy = 'more/${FOLDER}paper.md'`,
  ])('takes another path for none of the list: %s', (code, context) => {
    expect(walkOf(context, { 'src/reads.test.ts': `${code}\n` }).refusals).toEqual([])
  })

  it('says one line for a line of a test that both opens and names such a path', (context) => {
    const walked = walkOf(context, { 'src/reads.test.ts': `const notes = readFileSync('${NOT_PUBLISHED[0]}', 'utf8')\n` })
    expect(walked.refusals).toEqual(['src/reads.test.ts:1  a file or a folder that is not published: leave it out, or use one that is published'])
  })

  it('says one line for a line of a test that names several entries, with each of them', (context) => {
    const walked = walkOf(context, { 'src/reads.test.ts': `const made = ['${FOLDER}one.md', '${NOT_PUBLISHED[0]}', '${FOLDER}two.md']\n` })
    expect(walked.refusals).toEqual([refused('src/reads.test.ts', 1, `${FOLDER} and ${NOT_PUBLISHED[0]}`).replace('which is', 'which are')])
  })

  it('says each place of a text by its line and its entry, in the order of the lines', () => {
    const text = `const a = '${NOT_PUBLISHED[1]}'\n// ${NOT_PUBLISHED[0]}\nconst b = ['${FOLDER}one.md', '${NOT_PUBLISHED[0]}']\n`
    expect(namedByATest(text)).toEqual([
      { line: 1, entry: NOT_PUBLISHED[1] },
      { line: 3, entry: FOLDER },
      { line: 3, entry: NOT_PUBLISHED[0] },
    ])
  })

  it('lists five tests of this repository, each with its reason', () => {
    expect(TESTS_THAT_MAY_NAME.map(({ test }) => test)).toEqual(['cli/host/installed.test.ts', 'server/packShapesHanded.test.ts', 'src/nameGuard.test.ts', 'src/nameWrite.test.ts', 'src/publicGuard.test.ts'])
    for (const { why } of TESTS_THAT_MAY_NAME) expect(why).toMatch(/^[a-z][^.]{20,120}$/)
  })
})

describe('the guard on the lines that a landing adds', () => {
  it.each(NOTES.flatMap(([kind, samples]) => samples.map((sample, nth) => [kind, nth, sample] as const)))('refuses %s (%i)', (kind, _nth, sample) => {
    expect(buildersNotes(`one\n// ${sample}\n`)).toEqual([{ kind, line: 2, instead: expect.any(String) }])
  })

  it.each([
    'It asks the owner,  and waits in the inbox.',
    'The owner approves on Monday morning.',
    '"lead": the first piece of work the scenario sends, alone',
    '"name": "Checkpoint", "hint": "A saved machine image, to clone, suspend, resume, fork or roll back from"',
    'a second shape of that name is "Checkpoint 2"',
    'ruling out a cause, one at a time',
    '<path d="M12 3v18M3 12h18" /> and the path data M10,5 and M12-3, on an M4 chip',
    'the class owner-badge and the icon domain-owner',
    'os.tmpdir(), /tmp/arch3d-x1/out.png, ./tmp/ and tmp/<your folder>/x.png',
  ])('lets the app’s own words pass: %s', (line) => {
    expect(buildersNotes(line)).toEqual([])
  })

  it('reads the lines that a diff adds, each with its number in its file, and no line that it takes away', () => {
    const diff = [
      'diff --git a/src/one.ts b/src/one.ts',
      'index 1111111..2222222 100644',
      '--- a/src/one.ts',
      '+++ b/src/one.ts',
      '@@ -3,2 +3 @@ export function one() {',
      '-  return 1',
      '-  // gone',
      '+  return 2',
      '@@ -9,0 +9,2 @@',
      '+++ b/no-file.ts',
      '+last',
      '\\ No newline at end of file',
      'diff --git a/gone.ts b/gone.ts',
      'deleted file mode 100644',
      '--- a/gone.ts',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-all of it',
      'diff --git "a/docs/a \\"b\\".md" "b/docs/a \\"b\\".md"',
      '--- "a/docs/a \\"b\\".md"',
      '+++ "b/docs/a \\"b\\".md"',
      '@@ -0,0 +1 @@',
      '+new',
    ].join('\n')
    expect(addedLines(diff)).toEqual([
      { path: 'src/one.ts', line: 3, text: '  return 2' },
      { path: 'src/one.ts', line: 9, text: '++ b/no-file.ts' },
      { path: 'src/one.ts', line: 10, text: 'last' },
      { path: 'docs/a \\"b\\".md', line: 1, text: 'new' },
    ])
  })

  /**
   * A checkout whose last commit, the landing, adds a mailbox and a builder's number to a file that held a ruling's
   * number, moves a file, takes one away and writes two files that are not published: one that the list names,
   * and one under its folder. `base` is the commit
   * before it; `beside` is another commit on `base`, which takes the ruling's number out.
   */
  const landing = (context: TestContext) => {
    const folder = emptyFolder(context)
    const git = gitIn(folder)
    const [ruling, builder, mailbox] = [NOTES[0][1][0], NOTES[1][1][0], SAMPLES[2][1]]
    const commit = (name: string) => {
      git('add', '-A')
      git('commit', '-q', '-m', name)
      return git('rev-parse', 'HEAD')
    }
    git('init', '-q')
    writeFileSync(join(folder, 'kept.txt'), `one\n${ruling}\nthree\n`)
    writeFileSync(join(folder, 'moved.txt'), `${mailbox}\n`.repeat(3))
    writeFileSync(join(folder, 'left.txt'), `${mailbox}\n`)
    const base = commit('base')
    writeFileSync(join(folder, 'kept.txt'), 'one\nthree\n')
    const beside = commit('beside')
    git('checkout', '-q', '--detach', base)
    writeFileSync(join(folder, 'kept.txt'), `one\n${ruling}\nthree\nfour ${mailbox}\n${builder}\n`)
    writeFileSync(join(folder, NOT_PUBLISHED[0]), `${ruling}\n`)
    mkdirSync(join(folder, FOLDER), { recursive: true })
    writeFileSync(join(folder, FOLDER, 'paper.md'), `${ruling}\n`)
    renameSync(join(folder, 'moved.txt'), join(folder, 'moved-here.txt'))
    rmSync(join(folder, 'left.txt'))
    commit('the landing')
    return { folder, base, beside }
  }
  const ADDED = {
    files: 1,
    lines: 2,
    refusals: [expect.stringMatching(/^kept\.txt:4 {2}an email address: /), expect.stringMatching(/^kept\.txt:5 {2}a builder by a number: /)],
  }

  it('names what the commits since a commit add: not a line that stood, moved or left, and nothing of a file that is not published', (context) => {
    const { folder, base } = landing(context)
    expect(walkAdded(base, folder)).toEqual(ADDED)
  })

  it('reads from where the two part, where the commit named is beside the landing: what that commit took away is not added', (context) => {
    const { folder, beside } = landing(context)
    expect(walkAdded(beside, folder)).toEqual(ADDED)
  })

  it('reads a line that a landing adds to a file that is published elsewhere', (context) => {
    const folder = emptyFolder(context)
    const git = gitIn(folder)
    const commit = (path: string, text: string) => {
      mkdirSync(dirname(join(folder, path)), { recursive: true })
      writeFileSync(join(folder, path), text)
      git('add', '-A')
      git('commit', '-q', '-m', 'a file')
      return git('rev-parse', 'HEAD')
    }
    git('init', '-q')
    const [kind, sample] = SAMPLES[2]
    const base = commit('README.md', 'Draw.\n')
    commit(`${ELSEWHERE}one/notes.txt`, `${sample}\n`)
    expect(walkAdded(base, folder)).toEqual({ files: 1, lines: 1, refusals: [expect.stringContaining(`${ELSEWHERE}one/notes.txt:1  ${kind}: `)] })
  })

  it('does not hold the lines that a landing adds to the four kinds: a page is read whole, by the walk', (context) => {
    const folder = emptyFolder(context)
    const git = gitIn(folder)
    const commit = (text: string) => {
      writeFileSync(join(folder, 'README.md'), text)
      git('add', '-A')
      git('commit', '-q', '-m', 'a page')
      return git('rev-parse', 'HEAD')
    }
    git('init', '-q')
    const base = commit('Draw.\n')
    commit(`Draw.\n${SENTENCES[0][1]}\n`)
    expect(walkAdded(base, folder)).toEqual({ files: 1, lines: 1, refusals: [] })
    expect(walkTracked(folder, NO_RULES)).toMatchObject({ refusals: [expect.stringMatching(/^README\.md:2 {2}a page that speaks of itself: /)] })
  })

  it.each(['main', 'HEAD~1', '--output=taken', 'abc12'])('takes the commit to read from only by its hexadecimal digits: not %s', (base) => {
    expect(() => walkAdded(base)).toThrow('hexadecimal digits')
  })
})
