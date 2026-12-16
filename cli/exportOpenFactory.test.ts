import { chmod, cp, link, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `superglass export <diagram> --what open-factory`: the files that a drawing keeps of the factory folder that
 * it was made from. With --dry-run nothing is written; with --out <folder> they are written into that folder.
 */

const FIXTURES = fileURLToPath(new URL('../src/openFactory/fixtures', import.meta.url))
const folders: string[] = []

async function emptyFolder(): Promise<string> {
  // The folder as the disk names it: a link in the machine's own temporary folder is no part of a row.
  const folder = await realpath(await mkdtemp(path.join(tmpdir(), 'export-open-factory-')))
  folders.push(folder)
  return folder
}

async function said(args: string[], cwd: string = FIXTURES): Promise<{ exit: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd, home: cwd }
  const exit = await run(args, io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}

const everyFile = async (folder: string): Promise<string[]> => (await readdir(folder, { recursive: true })).sort()

afterAll(async () => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true })
})

const LISTED = 'The factory folder of "ticket-line": 11 files, all as they were read.'

describe('superglass export <diagram> --what open-factory --dry-run', () => {
  it('says how many files the drawing keeps, of a file and of a diagram of the workspace, and writes nothing', async () => {
    const workspace = await emptyFolder()
    const file = path.join(await emptyFolder(), 'desk.superglass.json')
    await said(['new', '--from-open-factory', 'ticket-line', '--dir', workspace])
    await said(['new', '--from-open-factory', 'ticket-line', '--file', file])
    const before = [await everyFile(workspace), await everyFile(path.dirname(file))]
    expect(await said(['export', 'ticket-line', '--what', 'open-factory', '--dry-run', '--dir', workspace])).toEqual({ exit: EXIT.ok, out: LISTED, err: '' })
    expect(await said(['export', file, '--what', 'open-factory', '--dry-run'], workspace)).toEqual({ exit: EXIT.ok, out: LISTED, err: '' })
    expect([await everyFile(workspace), await everyFile(path.dirname(file))]).toEqual(before)
  })

  it('answers the same through a running server', async () => {
    const base = await emptyFolder()
    const appDir = path.join(base, 'app')
    await mkdir(appDir)
    await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>')
    const running = await startServer({ dir: path.join(base, 'workspace'), port: 0, appDir, watch: false })
    try {
      await said(['new', '--from-open-factory', 'ticket-line', '--server', running.url])
      expect((await said(['export', 'ticket-line', '--what', 'open-factory', '--dry-run', '--server', running.url])).out).toBe(LISTED)
    } finally {
      await running.close()
    }
  })

  it('answers each path with its size as JSON, in the order in which the files were read, with the mark of a program', async () => {
    const workspace = await emptyFolder()
    await said(['new', '--from-open-factory', 'ticket-line', '--dir', workspace])
    const answer = JSON.parse((await said(['export', 'ticket-line', '--json', '--what', 'open-factory', '--dry-run', '--dir', workspace])).out)
    const read = JSON.parse((await said(['new', '--json', '--from-open-factory', 'ticket-line', '--dry-run'])).out)
    expect(answer).toEqual({ factory: 'ticket-line', files: read.files, bytes: read.bytes, written: false, changed: [], moved: [], notWritten: [], differs: { newShapes: 0, goneShapes: 0, changedLines: 0 } })
    expect(answer.files).toContainEqual({ path: 'skills/ticket-reply/scripts/draft-reply', bytes: 172, program: true })
  })

  it('says of one kept file that it is one, and of a factory with no name that it has none', async () => {
    const folder = await emptyFolder()
    await writeFile(path.join(folder, 'factory.yaml'), 'schemaVersion: "0.1"\n')
    const file = path.join(await emptyFolder(), 'mill.superglass.json')
    await said(['new', 'Mill', '--from-open-factory', folder, '--file', file])
    expect((await said(['export', file, '--what', 'open-factory', '--dry-run'])).out).toBe('The factory folder of a factory with no name: 1 file, as it was read.')
  })

  it('says of a drawing that keeps no folder that it holds none, and what to type (exit 4)', async () => {
    const workspace = await emptyFolder()
    await said(['new', 'Plain', '--dir', workspace])
    expect(await said(['export', 'plain', '--what', 'open-factory', '--dry-run', '--dir', workspace])).toEqual({
      exit: EXIT.refused,
      out: '',
      err: 'superglass: This drawing holds no factory folder. Draw one with: npx superglass new --from-open-factory <folder>',
    })
  })

  it('writes nothing without --dry-run and says what to type; no --format and no --out goes with it; --dry-run goes with nothing else', async () => {
    const workspace = await emptyFolder()
    await said(['new', '--from-open-factory', 'ticket-line', '--dir', workspace])
    const before = await everyFile(workspace)
    const first = async (args: string[]) => {
      const answer = await said(['export', 'ticket-line', ...args, '--dir', workspace], workspace)
      return [answer.exit, answer.out, answer.err.split('\n')[0]]
    }
    expect(await first(['--what', 'open-factory'])).toEqual([EXIT.usage, '', 'superglass: --what open-factory needs --dry-run, which lists the files and writes nothing, or --out <folder>, which writes them.'])
    expect(await first(['--what', 'open-factory', '--format', 'json'])).toEqual([EXIT.usage, '', 'superglass: --what open-factory needs --dry-run, which lists the files and writes nothing, or --out <folder>, which writes them.'])
    expect(await first(['--what', 'open-factory', '--dry-run', '--out', 'folder'])).toEqual([EXIT.usage, '', 'superglass: --out does not go with --what open-factory --dry-run: nothing is written.'])
    expect(await first(['--what', 'open-factory', '--dry-run', '--format', 'json'])).toEqual([EXIT.usage, '', 'superglass: --format does not go with --what open-factory --dry-run: nothing is written.'])
    expect(await first(['--format', 'json', '--out', 'x.json', '--dry-run'])).toEqual([EXIT.usage, '', 'superglass: --dry-run goes with --what open-factory.'])
    expect(await everyFile(workspace)).toEqual(before)
  })
})

const CHANGED = [
  'The factory folder of "ticket-line": 11 files, 9 as they were read.',
  'Changed: factory.yaml (1 value), workers/checker/worker.md (1 value).',
  'Moved: workers/reviewer -> workers/checker.',
]

/** A workspace with the drawing of "ticket-line" after these operations: by default the model of the worker "reviewer" was changed and the worker was renamed. */
async function changedDrawing(operations: unknown[] = [{ op: 'updateShape', shape: 'reviewer', label: 'checker', factory: { facts: { workerRole: 'review', model: 'large' } } }]): Promise<string> {
  const workspace = await emptyFolder()
  const ops = path.join(await emptyFolder(), 'ops.json')
  await writeFile(ops, JSON.stringify(operations))
  await said(['new', '--from-open-factory', 'ticket-line', '--dir', workspace])
  expect((await said(['apply', 'ticket-line', ops, '--dir', workspace])).exit).toBe(EXIT.ok)
  return workspace
}

describe('superglass export <diagram> --what open-factory --dry-run, after the drawing was changed', () => {
  it('says which files a changed fact and a renamed shape change and which folder moves, and writes nothing', async () => {
    const workspace = await changedDrawing()
    const before = await everyFile(workspace)
    expect(await said(['export', 'ticket-line', '--what', 'open-factory', '--dry-run', '--dir', workspace])).toEqual({ exit: EXIT.ok, out: CHANGED.join('\n'), err: '' })
    expect(await everyFile(workspace)).toEqual(before)
  })

  it('answers as JSON the path and the size that each file would have, what changed, what moved and what is not written', async () => {
    const workspace = await changedDrawing()
    const answer = JSON.parse((await said(['export', 'ticket-line', '--json', '--what', 'open-factory', '--dry-run', '--dir', workspace])).out)
    const read = JSON.parse((await said(['new', '--json', '--from-open-factory', 'ticket-line', '--dry-run'])).out)
    const longer: Record<string, number> = { 'factory.yaml': 'checker'.length - 'reviewer'.length, 'workers/reviewer/worker.md': 'large'.length - 'auto'.length }
    expect(answer).toEqual({
      factory: 'ticket-line',
      files: read.files.map((file: { path: string; bytes: number }) => ({ ...file, path: file.path.replace('workers/reviewer/', 'workers/checker/'), bytes: file.bytes + (longer[file.path] ?? 0) })),
      bytes: read.bytes,
      written: false,
      changed: [{ path: 'factory.yaml', values: 1 }, { path: 'workers/checker/worker.md', values: 1 }],
      moved: [{ from: 'workers/reviewer', to: 'workers/checker' }],
      notWritten: [],
      differs: { newShapes: 0, goneShapes: 0, changedLines: 0 },
    })
  })

  it('docs/open-factory.md shows what the command says after a fact and a name were changed, to the letter', async () => {
    const page = await readFile(fileURLToPath(new URL('../docs/open-factory.md', import.meta.url)), 'utf8')
    expect(page).toContain(`$ superglass export ticket-line --what open-factory --dry-run\n${CHANGED.join('\n')}\n\`\`\``)
  })
})

describe('superglass export <diagram> --what open-factory --out <folder>', () => {
  const WROTE = [
    ...CHANGED,
    'Wrote 11 files to out/ticket-line: factory.yaml, "automations/New ticket/automation.md", automations/nightly-sweep/automation.md, runners/linux-small.yaml, "scorers/Reply quality/scorer.md", skills/ticket-reply/SKILL.md, skills/ticket-reply/scripts/draft-reply, webhooks/helpdesk.yaml and 3 more.',
    'Made so that it can be run: skills/ticket-reply/scripts/draft-reply.',
  ]
  const OUT = ['--what', 'open-factory', '--out']

  /** Every folder and every file that a folder holds once these files are in it. */
  const holding = (paths: string[]): string[] => [...new Set(paths.flatMap((at) => at.split('/').map((_, depth, parts) => parts.slice(0, depth + 1).join(path.sep))))].sort()

  /** The files that the drawing of a workspace would write, as the dry run lists them. */
  async function listed(workspace: string): Promise<Array<{ path: string; bytes: number; program?: true }>> {
    return JSON.parse((await said(['export', 'ticket-line', '--json', '--what', 'open-factory', '--dry-run', '--dir', workspace])).out).files
  }

  it('writes every file that the dry run lists under its path, with its bytes, into a folder that is not there, and names what it wrote', async () => {
    const workspace = await changedDrawing()
    const row = await emptyFolder()
    expect(await said(['export', 'ticket-line', ...OUT, 'out/ticket-line', '--dir', workspace], row)).toEqual({ exit: EXIT.ok, out: WROTE.join('\n'), err: '' })
    const files = await listed(workspace)
    expect(await everyFile(row)).toEqual(holding(files.map((file) => `out/ticket-line/${file.path}`)))
    for (const file of files) {
      const written = await stat(path.join(row, 'out', 'ticket-line', file.path))
      expect([file.path, written.size, (written.mode & 0o100) !== 0]).toEqual([file.path, file.bytes, file.program === true])
    }
    expect(await readFile(path.join(row, 'out', 'ticket-line', 'workers', 'checker', 'worker.md'), 'utf8')).toContain('model: large')
  })

  it('says that nothing needed writing where the folder holds every file already', async () => {
    const workspace = await changedDrawing()
    const row = await emptyFolder()
    await said(['export', 'ticket-line', ...OUT, 'out/ticket-line', '--dir', workspace], row)
    const again = [...CHANGED, 'Nothing needed writing: every file is already in out/ticket-line with the same bytes.'].join('\n')
    for (const more of [[], ['--replace']]) expect(await said(['export', 'ticket-line', ...OUT, 'out/ticket-line', ...more, '--dir', workspace], row)).toEqual({ exit: EXIT.ok, out: again, err: '' })
  })

  it('names a second name that a cut write left beside a whole file, in one line and as leftover in --json, and removes nothing', async () => {
    const workspace = await changedDrawing()
    const row = await emptyFolder()
    const command = ['export', 'ticket-line', ...OUT, 'out', '--dir', workspace]
    await said(command, row)
    await link(path.join(row, 'out/factory.yaml'), path.join(row, 'out/.0123456789ab.tmp'))
    const before = await everyFile(row)
    expect((await said(command, row)).out.split('\n').slice(-2)).toEqual([
      'Nothing needed writing: every file is already in out with the same bytes.',
      'Second name that a write leaves where it is cut: .0123456789ab.tmp of factory.yaml. Nothing is deleted: you may remove it, and the file stays whole.',
    ])
    expect(JSON.parse((await said([...command, '--json'], row)).out).leftover).toEqual([{ file: 'factory.yaml', name: '.0123456789ab.tmp' }])
    expect(await everyFile(row)).toEqual(before)
    expect(before).toContain('out/.0123456789ab.tmp')
  })

  it('writes nothing into a folder in which a file differs and names the file (exit 4); with --replace it writes over that file alone and names what stays under its old name', async () => {
    const workspace = await changedDrawing()
    const row = await emptyFolder()
    await cp(path.join(FIXTURES, 'ticket-line'), path.join(row, 'copy'), { recursive: true })
    const before = await everyFile(row)
    const asRead = await readFile(path.join(row, 'copy', 'factory.yaml'), 'utf8')
    expect(await said(['export', 'ticket-line', ...OUT, 'copy', '--dir', workspace], row)).toEqual({
      exit: EXIT.refused,
      out: '',
      err: 'superglass: Nothing was written: 1 file in copy differs from what would be written: factory.yaml. Add --replace to write over it.',
    })
    expect([await everyFile(row), await readFile(path.join(row, 'copy', 'factory.yaml'), 'utf8')]).toEqual([before, asRead])
    expect(await said(['export', 'ticket-line', ...OUT, 'copy', '--replace', '--dir', workspace], row)).toEqual({
      exit: EXIT.ok,
      out: [
        ...CHANGED,
        'Wrote 1 file to copy: workers/checker/worker.md.',
        'Written over: factory.yaml.',
        'Already there with the same bytes: 9 files.',
        'Still there under its old name: workers/reviewer. Nothing is deleted: remove it yourself if the factory should not have both.',
      ].join('\n'),
      err: '',
    })
    expect(await everyFile(row)).toEqual([...before, 'copy/workers/checker', 'copy/workers/checker/worker.md'].map((at) => at.split('/').join(path.sep)).sort())
    expect(await readFile(path.join(row, 'copy', 'factory.yaml'), 'utf8')).toBe(asRead.replace('reviewer', 'checker'))
  })

  it('answers as JSON what the dry run answers, with the folder and each path that was made, written over or left', async () => {
    const workspace = await changedDrawing()
    const row = await emptyFolder()
    const dry = JSON.parse((await said(['export', 'ticket-line', '--json', '--what', 'open-factory', '--dry-run', '--dir', workspace])).out)
    const answer = JSON.parse((await said(['export', 'ticket-line', '--json', ...OUT, 'folder', '--dir', workspace], row)).out)
    const paths = dry.files.map((file: { path: string }) => file.path)
    expect(answer).toEqual({ ...dry, written: true, out: path.join(row, 'folder'), made: paths, replaced: [], unchanged: [], programs: ['skills/ticket-reply/scripts/draft-reply'], stays: [] })
    const again = JSON.parse((await said(['export', 'ticket-line', '--json', ...OUT, 'folder', '--dir', workspace], row)).out)
    expect(again).toMatchObject({ written: true, made: [], replaced: [], unchanged: paths, programs: [], stays: [] })
  })

  it('refuses a folder that is a link and a name that not every disk can hold, and writes nothing (exit 4)', async () => {
    const row = await emptyFolder()
    await mkdir(path.join(row, 'real'))
    await symlink(path.join(row, 'real'), path.join(row, 'link'))
    expect(await said(['export', 'ticket-line', ...OUT, 'link', '--replace', '--dir', await changedDrawing()], row)).toEqual({
      exit: EXIT.refused,
      out: '',
      err: 'superglass: Nothing was written: link is a link, and a factory folder is not written through a link. Give the folder itself.',
    })
    const device = await changedDrawing([{ op: 'updateShape', shape: 'linux-small', label: 'nul' }])
    expect(await said(['export', 'ticket-line', ...OUT, 'folder', '--dir', device], row)).toEqual({
      exit: EXIT.refused,
      out: '',
      err: 'superglass: Nothing was written: runners/nul.yaml (a name that Windows keeps for a device) cannot be written to every disk. Give the shape another name in the drawing.',
    })
    expect(JSON.parse((await said(['export', 'ticket-line', '--json', ...OUT, 'folder', '--dir', device], row)).err)).toMatchObject({ exit: EXIT.refused, out: path.join(row, 'folder'), refused: 'names', unwritable: [{ path: 'runners/nul.yaml', why: 'device' }] })
    expect(await everyFile(row)).toEqual(['link', 'real'])
  })

  it('writes no kept file of a drawing written by hand whose path is not one of a factory folder: the folder holds the others and nothing lands beside it', async () => {
    const row = await emptyFolder()
    const file = path.join(row, 'desk.superglass.json')
    await said(['new', '--from-open-factory', 'ticket-line', '--file', file])
    const drawing = JSON.parse(await readFile(file, 'utf8'))
    const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
    const up = sign(46, 46)
    const strange = [up, `skills/${up}/${up}/escaped.md`, `${sign(47)}escaped.md`, `skills/reply${sign(92)}a.md`, `C${sign(58)}/escaped.md`, `skills/reply/${sign(46)}env`, `skills/reply/a${sign(10)}b`, 'escaped.md', `skills/reply/${'x'.repeat(300)}`, 'factory.yaml']
    const kept: Array<{ path: string }> = drawing.factoryFolder.files
    const [one] = kept
    drawing.factoryFolder.files = [...kept, ...strange.map((at) => ({ ...one, path: at }))]
    await writeFile(file, JSON.stringify(drawing))
    expect((await said(['export', file, ...OUT, 'out/folder'], row)).exit).toBe(EXIT.ok)
    expect(await everyFile(row)).toEqual(['desk.superglass.json', ...holding(kept.map((at) => `out/folder/${at.path}`))].sort())
  })

  it('says each kept file of a drawing written by hand that is not written, a line a reason with the first three names, and as leftOut in --json (exit 0); in the dry run too', async () => {
    const row = await emptyFolder()
    const file = path.join(row, 'desk.superglass.json')
    await said(['new', '--from-open-factory', 'ticket-line', '--file', file])
    const drawing = JSON.parse(await readFile(file, 'utf8'))
    const kept: Array<{ path: string; text: string }> = drawing.factoryFolder.files
    const up = String.fromCodePoint(46, 46)
    const escape = `skills/reply/a${String.fromCodePoint(27)}[2J`
    const strange = [`${up}/escaped.md`, escape, 'escaped.md', 'Makefile'].map((at) => ({ ...kept[0], path: at }))
    drawing.factoryFolder.files = [...kept, ...strange, { ...kept[0] }, { ...kept[1], path: 'webhooks/run.yaml', program: true }, { path: 'skills/reply/none.md' }, { path: 'skills/reply/big.md', text: 'x'.repeat(262_145) }]
    await writeFile(file, JSON.stringify(drawing))
    const lines = [
      `Left out: 4 files of the drawing with no path of a factory folder: ${up}/escaped.md, "skills/reply/a\\u001b[2J", escaped.md and 1 more.`,
      'Left out: 1 file of the drawing past the bytes that a factory folder may have (262,144 in a file, 4,194,304 in all): skills/reply/big.md.',
      'Left out: 1 file of the drawing marked as a program where none may stand: webhooks/run.yaml.',
      `Left out: 1 file of the drawing under a path that stands already: ${kept[0].path}.`,
      'Left out: 1 file of the drawing with bytes that are not written as "text" or "base64": skills/reply/none.md.',
    ]
    const leftOut = [
      { why: 'notKept', files: 4, first: strange.slice(0, 3).map((one) => one.path) },
      { why: 'bytes', files: 1, first: ['skills/reply/big.md'] },
      { why: 'program', files: 1, first: ['webhooks/run.yaml'] },
      { why: 'twice', files: 1, first: [kept[0].path] },
      { why: 'noBytes', files: 1, first: ['skills/reply/none.md'] },
    ]
    const dry = await said(['export', file, '--what', 'open-factory', '--dry-run'], row)
    expect([dry.exit, dry.out.split('\n').slice(1)]).toEqual([EXIT.ok, lines])
    expect(JSON.parse((await said(['export', file, '--json', '--what', 'open-factory', '--dry-run'], row)).out).leftOut).toEqual(leftOut)
    const wrote = await said(['export', file, ...OUT, 'out/folder'], row)
    expect([wrote.exit, wrote.out.split('\n').slice(1, 6), wrote.out.split('\n')[6]]).toEqual([EXIT.ok, lines, expect.stringMatching(/^Wrote 11 files to out\/folder: /)])
    expect(JSON.parse((await said(['export', file, '--json', ...OUT, 'out/folder'], row)).out)).toMatchObject({ written: true, leftOut, unchanged: kept.map((one) => one.path) })
    expect(await everyFile(row)).toEqual(['desk.superglass.json', ...holding(kept.map((at) => `out/folder/${at.path}`))].sort())
  })

  it('writes nothing of a drawing whose factory.yaml is left out and says so in one sentence (exit 4); the dry run names it', async () => {
    const row = await emptyFolder()
    const file = path.join(row, 'desk.superglass.json')
    await said(['new', '--from-open-factory', 'ticket-line', '--file', file])
    const drawing = JSON.parse(await readFile(file, 'utf8'))
    drawing.factoryFolder.files = drawing.factoryFolder.files.map((one: { path: string }) => (one.path === 'factory.yaml' ? { ...one, program: true } : one))
    await writeFile(file, JSON.stringify(drawing))
    for (const more of [[], ['--replace']]) {
      expect(await said(['export', file, ...OUT, 'out/folder', ...more], row)).toEqual({
        exit: EXIT.refused,
        out: '',
        err: 'superglass: Nothing was written: factory.yaml of the drawing is left out (marked as a program where none may stand), and a factory folder is not written without it.',
      })
    }
    expect(JSON.parse((await said(['export', file, '--json', ...OUT, 'out/folder'], row)).err)).toMatchObject({ exit: EXIT.refused, leftOut: [{ why: 'program', files: 1, first: ['factory.yaml'] }] })
    expect(await everyFile(row)).toEqual(['desk.superglass.json'])
    const dry = await said(['export', file, '--what', 'open-factory', '--dry-run'], row)
    expect([dry.exit, dry.out.split('\n').at(-1)]).toEqual([EXIT.ok, 'Left out: 1 file of the drawing marked as a program where none may stand: factory.yaml.'])
  })

  it.each([
    ['is not among them', (files: Array<{ path: unknown }>) => files.filter((one) => one.path !== 'factory.yaml')],
    ['is spelled Factory.yaml', (files: Array<{ path: unknown }>) => files.map((one) => (one.path === 'factory.yaml' ? { ...one, path: 'Factory.yaml' } : one))],
    ['is written ./factory.yaml', (files: Array<{ path: unknown }>) => files.map((one) => (one.path === 'factory.yaml' ? { ...one, path: './factory.yaml' } : one))],
    ['has a path that is no text', (files: Array<{ path: unknown }>) => files.map((one) => (one.path === 'factory.yaml' ? { ...one, path: 7 } : one))],
  ])('writes nothing of a drawing whose kept files hold no factory.yaml (it %s) and says so in one sentence (exit 4); the dry run names it and ends 0', async (_, without) => {
    const row = await emptyFolder()
    const file = path.join(row, 'desk.superglass.json')
    await said(['new', '--from-open-factory', 'ticket-line', '--file', file])
    const drawing = JSON.parse(await readFile(file, 'utf8'))
    drawing.factoryFolder.files = without(drawing.factoryFolder.files)
    await writeFile(file, JSON.stringify(drawing))
    for (const more of [[], ['--replace']]) {
      expect(await said(['export', file, ...OUT, 'out/folder', ...more], row)).toEqual({
        exit: EXIT.refused,
        out: '',
        err: 'superglass: Nothing was written: the drawing keeps no factory.yaml, and a factory folder is not written without it.',
      })
    }
    expect(JSON.parse((await said(['export', file, '--json', ...OUT, 'out/folder'], row)).err)).toMatchObject({ exit: EXIT.refused })
    expect(await everyFile(row)).toEqual(['desk.superglass.json'])
    const dry = await said(['export', file, '--what', 'open-factory', '--dry-run'], row)
    expect([dry.exit, dry.out.split('\n').at(-1)]).toEqual([EXIT.ok, 'The drawing keeps no factory.yaml: a factory folder is not written without it.'])
    expect(JSON.parse((await said(['export', file, '--json', '--what', 'open-factory', '--dry-run'], row)).out)).toMatchObject({ written: false, noFactoryFile: true })
  })

  it.skipIf(process.getuid?.() === 0)('stops at the first file that the disk refuses and says what was written before it and how many files were not (exit 1); the same command again writes the rest', async () => {
    const workspace = await changedDrawing()
    const row = await emptyFolder()
    const closed = path.join(row, 'folder', 'workers', 'checker')
    await mkdir(closed, { recursive: true })
    await chmod(closed, 0o500)
    const command = ['export', 'ticket-line', ...OUT, 'folder', '--replace', '--dir', workspace]
    const files = (await listed(workspace)).map((file) => file.path)
    try {
      const stopped = await said(command, row)
      expect([stopped.exit, stopped.out]).toEqual([EXIT.failed, ''])
      expect(stopped.err).toMatch(/^superglass: Stopped at workers\/checker\/worker\.md: EACCES: permission denied, open '\.[0-9a-f]{12}\.tmp'\. Written before it: factory\.yaml, .+\. Not written: \d+ files?\. The same command again writes the rest\.$/)
      const answer = JSON.parse((await said([...command, '--json'], row)).err)
      expect(answer).toMatchObject({ exit: EXIT.failed, out: path.join(row, 'folder'), at: 'workers/checker/worker.md', written: [], left: files.length - files.indexOf('workers/checker/worker.md') })
      expect(await everyFile(row)).toEqual(holding(['folder/workers/checker', ...files.slice(0, files.indexOf('workers/checker/worker.md')).map((at) => `folder/${at}`)]))
    } finally {
      await chmod(closed, 0o700)
    }
    expect((await said(command, row)).exit).toBe(EXIT.ok)
    expect(await everyFile(row)).toEqual(holding(files.map((at) => `folder/${at}`)))
  })

  it('takes no --replace without --out, no --format, and no --out that names a file to pack, the standard output or a text that is no path', async () => {
    const workspace = await changedDrawing()
    const row = await emptyFolder()
    const first = async (args: string[]) => {
      const answer = await said(['export', 'ticket-line', ...args, '--dir', workspace], row)
      return [answer.exit, answer.out, answer.err.split('\n')[0]]
    }
    const noPath = `folder${String.fromCodePoint(10)}next${String.fromCodePoint(27)}[2J`
    expect(await first(['--format', 'json', '--out', 'x.json', '--replace'])).toEqual([EXIT.usage, '', 'superglass: --replace goes with --what open-factory --out <folder>: it writes over the files there that differ.'])
    expect(await first(['--what', 'open-factory', '--dry-run', '--replace'])).toEqual([EXIT.usage, '', 'superglass: --replace goes with --what open-factory --out <folder>: it writes over the files there that differ.'])
    expect(await first([...OUT, 'folder', '--format', 'json'])).toEqual([EXIT.usage, '', 'superglass: --format does not go with --what open-factory: each file of the folder is written as the drawing keeps it.'])
    for (const out of ['-', 'folder.zip', 'Folder.ZIP', noPath, 'x'.repeat(5000)]) expect(await first([...OUT, out])).toEqual([EXIT.usage, '', 'superglass: --out names a folder here: the files of the factory folder are written into it.'])
    // A megabyte is refused as every argument of that length is, before the command reads it.
    expect((await first([...OUT, 'x'.repeat(1024 * 1024)])).slice(0, 2)).toEqual([EXIT.usage, ''])
    expect(await everyFile(row)).toEqual([])
  })

  it('follows a link above the folder that is named, as every command does, and names the folder that the files stand in, in the line of the write and as realOut', async () => {
    const workspace = await changedDrawing()
    const row = await emptyFolder()
    await mkdir(path.join(row, 'behind'))
    await symlink(path.join(row, 'behind'), path.join(row, 'lnk'))
    const real = path.join(row, 'behind', 'sub')
    const through = `lnk/sub (a link on the way leads to ${real})`
    const command = ['export', 'ticket-line', ...OUT, 'lnk/sub', '--dir', workspace]
    expect(await said(command, row)).toEqual({ exit: EXIT.ok, out: WROTE.join('\n').replace('out/ticket-line', through), err: '' })
    expect(await everyFile(path.join(row, 'behind'))).toEqual(holding((await listed(workspace)).map((file) => `sub/${file.path}`)))
    expect((await said(command, row)).out).toContain(`Nothing needed writing: every file is already in ${through} with the same bytes.`)
    expect(JSON.parse((await said([...command, '--json'], row)).out)).toMatchObject({ out: path.join(row, 'lnk', 'sub'), realOut: real })
    await writeFile(path.join(real, 'factory.yaml'), 'other')
    expect(JSON.parse((await said([...command, '--json'], row)).err)).toMatchObject({ exit: EXIT.refused, out: path.join(row, 'lnk', 'sub'), realOut: real, refused: 'differ' })
  })

  it('takes no empty --out (exit 2) and names --out . for the folder that the command runs in, which is written into as before', async () => {
    const workspace = await changedDrawing()
    const row = await emptyFolder()
    await writeFile(path.join(row, 'mine.txt'), 'mine')
    const first = async (out: string, more: string[] = []) => {
      const answer = await said(['export', 'ticket-line', ...OUT, out, ...more, '--dir', workspace], row)
      return [answer.exit, answer.out, answer.err.split('\n')[0]]
    }
    // A name of blanks alone is no name either: a space, a no-break space and a wide space, each made from its number.
    const blanks = [0x20, 0xa0, 0x3000].map((mark) => String.fromCodePoint(mark))
    for (const out of ['', ...blanks, blanks.join(''), blanks[0].repeat(3)]) {
      for (const more of [[], ['--replace']]) expect(await first(out, more)).toEqual([EXIT.usage, '', 'superglass: --out needs a folder here, and a name that is empty or all blanks is none: give --out . for the folder that the command runs in.'])
    }
    expect(await everyFile(row)).toEqual(['mine.txt'])
    expect((await first('.', ['--replace']))[0]).toBe(EXIT.ok)
    expect(await everyFile(row)).toEqual(['mine.txt', ...holding((await listed(workspace)).map((file) => file.path))].sort())
  })

  it('docs/open-factory.md shows what the command says when it writes the folder of that drawing, to the letter', async () => {
    const page = await readFile(fileURLToPath(new URL('../docs/open-factory.md', import.meta.url)), 'utf8')
    expect(page).toContain(`$ superglass export ticket-line --what open-factory --out out/ticket-line\n${WROTE.join('\n')}\n\`\`\``)
  })
})
