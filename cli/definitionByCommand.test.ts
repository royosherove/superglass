import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { EXPORT_FORMATS, EXPORT_WHATS, notExportedAs } from '../server/render'
import { LANTERNS, LANTERNS_FILE, LANTERNS_HOLD, TWO_LEFT_OUT, TWO_LEFT_OUT_SAID } from '../server/testing/lanternWorks'
import { definitionFileOf } from '../src/api/definitionFile'
import { applyOps } from '../src/api/ops'
import { loadMap } from '../src/definition/map'
import { REFUSED } from '../src/definition/said'
import { importer } from '../src/import/definition'
import { createDocument } from '../src/model/defaults'
import { formatFromFile } from './commands/output'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `export --what definition`: the command line hands out the definition file of a drawing, the file that the app
 * saves, to the byte; says under "Wrote" what the file holds and what it leaves out; and refuses in one sentence.
 * The command is typed as a person types it, on a workspace of these rows.
 */

let root: string
let dir: string
let app: string

interface Ran {
  code: number
  out: string
  err: string
}

/** The command, typed in the folder `cwd` of these rows. */
async function typed(args: string[], cwd = root): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** A new folder of these rows for a person to stand in. */
async function standingIn(name: string): Promise<string> {
  const folder = path.join(root, name)
  await mkdir(folder)
  return folder
}

/** The file as the app writes it for a drawing made by these operations. */
async function fileOfApp(ops: readonly object[]): Promise<string> {
  const written = definitionFileOf(applyOps(createDocument('Lantern works'), ops).doc, await loadMap())
  if ('refused' in written) throw new Error(written.refused)
  return written.text
}

/** The file opened by the importer under its name and written again. */
async function openedAndWrittenAgain(text: string, name: string): Promise<string> {
  const read = await importer.read(new TextEncoder().encode(text), name)
  if ('refused' in read) throw new Error(JSON.stringify(read.refused))
  const again = definitionFileOf(read.doc, await loadMap())
  if ('refused' in again) throw new Error(again.refused)
  return again.text
}

const WROTE = /^Wrote .* \([^)]*, rendered in Node\)$/

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'definition-by-command-'))
  dir = path.join(root, 'ws')
  await mkdir(dir)
  for (const [name, ops] of [['Lantern works', LANTERNS], ['Two left out', TWO_LEFT_OUT]] as const) {
    const file = path.join(root, `${name}.ops.json`)
    await writeFile(file, JSON.stringify(ops))
    expect((await typed(['new', name, '--from-ops', file, '--dir', dir])).code).toBe(EXIT.ok)
  }
  expect((await typed(['new', 'Bare bench', '--dir', dir])).code).toBe(EXIT.ok)
  app = await fileOfApp(LANTERNS)
})

afterAll(() => rm(root, { recursive: true, force: true }))

describe('export --what definition', () => {
  it('writes the bytes of the app to the file of --out, to standard output and, with no --out, under the name of the app; each opens again and is written again the same', async () => {
    const cwd = await standingIn('three-ways')
    const named = await typed(['export', 'lantern-works', '--what', 'definition', '--out', 'by-hand.definition.yaml', '--dir', dir], cwd)
    const printed = await typed(['export', 'lantern-works', '--what', 'definition', '--format', 'yaml', '--out', '-', '--dir', dir], cwd)
    const unnamed = await typed(['export', 'lantern-works', '--what', 'definition', '--format', 'yaml', '--dir', dir], cwd)
    expect([named.code, printed.code, unnamed.code]).toEqual([EXIT.ok, EXIT.ok, EXIT.ok])
    expect((await readdir(cwd)).sort()).toEqual(['by-hand.definition.yaml', LANTERNS_FILE])
    const written = [await readFile(path.join(cwd, 'by-hand.definition.yaml'), 'utf8'), printed.out, await readFile(path.join(cwd, LANTERNS_FILE), 'utf8')]
    expect(written).toEqual([app, app, app])
    for (const text of written) expect(await openedAndWrittenAgain(text, LANTERNS_FILE)).toBe(text)
  })

  it('reads the format from a name that ends .yaml, .yml or .definition.yaml', async () => {
    for (const name of ['a.yaml', 'b.yml', 'c.definition.yaml', 'D.YML']) expect([name, formatFromFile(name)]).toEqual([name, 'yaml'])
    const cwd = await standingIn('endings')
    for (const name of ['a.yaml', 'b.yml', 'c.definition.yaml']) {
      expect([name, (await typed(['export', 'lantern-works', '--what', 'definition', '--out', name, '--dir', dir], cwd)).code]).toEqual([name, EXIT.ok])
      expect(await readFile(path.join(cwd, name), 'utf8')).toBe(app)
    }
  })

  it('says under Wrote what the file holds and what is not in it, a sentence a line: on the error stream with --out -, and under --json among the keys', async () => {
    const cwd = await standingIn('said')
    const one = (await typed(['export', 'lantern-works', '--what', 'definition', '--out', 'one.yaml', '--dir', dir], cwd)).out.split('\n')
    expect(one[0]).toMatch(WROTE)
    expect(one.slice(1)).toEqual([LANTERNS_HOLD])
    const named = await typed(['export', 'two-left-out', '--what', 'definition', '--out', 'two.yaml', '--dir', dir], cwd)
    expect(named.out.split('\n')[0]).toMatch(WROTE)
    expect([named.out.split('\n').slice(1), named.err]).toEqual([TWO_LEFT_OUT_SAID, ''])
    const printed = await typed(['export', 'two-left-out', '--what', 'definition', '--format', 'yaml', '--out', '-', '--dir', dir], cwd)
    expect(printed.out).toBe(await fileOfApp(TWO_LEFT_OUT))
    expect(printed.err.split('\n')).toEqual([expect.stringMatching(new RegExp(`^Wrote ${LANTERNS_FILE.replaceAll('.', '\\.')} to standard output \\([^)]*, rendered in Node\\)$`)), ...TWO_LEFT_OUT_SAID])
    const asJson = JSON.parse((await typed(['export', 'two-left-out', '--what', 'definition', '--out', 'two.yaml', '--json', '--dir', dir], cwd)).out) as Record<string, unknown>
    expect(asJson).toMatchObject({ format: 'yaml', mime: 'application/yaml', renderer: 'node', out: path.join(cwd, 'two.yaml'), said: TWO_LEFT_OUT_SAID.join('\n') })
  })

  it('ends with exit code 4 and the sentence of the writer for a drawing with no slot, and writes no file', async () => {
    const cwd = await standingIn('bare')
    for (const out of [[], ['--out', 'bare.yaml'], ['--out', '-']]) {
      const refused = await typed(['export', 'bare-bench', '--what', 'definition', '--format', 'yaml', ...out, '--dir', dir], cwd)
      expect([refused.code, refused.out]).toEqual([EXIT.refused, ''])
      expect(refused.err).toContain(REFUSED.noSlot)
    }
    expect(await readdir(cwd)).toEqual([])
  })

  it('does not replace a file that stands under the name of the app', async () => {
    const cwd = await standingIn('standing')
    await writeFile(path.join(cwd, LANTERNS_FILE), 'kept by hand')
    const refused = await typed(['export', 'lantern-works', '--what', 'definition', '--format', 'yaml', '--dir', dir], cwd)
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('so nothing was written: use --out <file> to name the file yourself')
    expect(await readFile(path.join(cwd, LANTERNS_FILE), 'utf8')).toBe('kept by hand')
    expect(await readdir(cwd)).toEqual([LANTERNS_FILE])
  })

  it('needs no format: the kind alone, by its flag or by its key, writes the file of the app under its name, and typed again it leaves the folder as it stood', async () => {
    for (const kind of [['--what', 'definition'], ['--option', 'what=definition']]) {
      const cwd = await standingIn(`kind-alone-by-${kind[0].slice(2)}`)
      const first = await typed(['export', 'lantern-works', ...kind, '--dir', dir], cwd)
      expect([kind[0], first.code, await readdir(cwd)]).toEqual([kind[0], EXIT.ok, [LANTERNS_FILE]])
      const written = await readFile(path.join(cwd, LANTERNS_FILE), 'utf8')
      expect(written).toBe(app)
      expect(await openedAndWrittenAgain(written, LANTERNS_FILE)).toBe(written)
      const again = await typed(['export', 'lantern-works', ...kind, '--dir', dir], cwd)
      expect([kind[0], again.code, again.out, (await readdir(cwd)).length]).toEqual([kind[0], EXIT.refused, '', 1])
      expect(await readFile(path.join(cwd, LANTERNS_FILE), 'utf8')).toBe(app)
    }
  })

  it('needs no format beside --out either: - prints the bytes and writes no file, and a name with no ending or with an ending of no format is written under that name', async () => {
    const cwd = await standingIn('kind-and-out')
    const printed = await typed(['export', 'lantern-works', '--what', 'definition', '--out', '-', '--dir', dir], cwd)
    expect([printed.code, printed.out, await readdir(cwd)]).toEqual([EXIT.ok, app, []])
    for (const name of ['wick-ledger', 'wick-ledger.tallow']) {
      expect([name, (await typed(['export', 'lantern-works', '--what', 'definition', '--out', name, '--dir', dir], cwd)).code]).toEqual([name, EXIT.ok])
      expect(await readFile(path.join(cwd, name), 'utf8')).toBe(app)
    }
    expect((await readdir(cwd)).sort()).toEqual(['wick-ledger', 'wick-ledger.tallow'])
  })

  it('stays a usage error where the format of another kind is typed beside it, and where nothing says a kind or a format', async () => {
    const cwd = await standingIn('still-usage')
    for (const [flag, value, format] of [['--out', 'wick.json', 'json'], ['--out', 'wick.md', 'md'], ['--format', 'md', 'md']] as const) {
      const refused = await typed(['export', 'lantern-works', '--what', 'definition', flag, value, '--dir', dir], cwd)
      expect([value, refused.code, refused.out]).toEqual([value, EXIT.usage, ''])
      expect(refused.err).toContain(`--what definition: ${notExportedAs('definition', format)}`)
    }
    const bare = await typed(['export', 'lantern-works', '--dir', dir], cwd)
    expect([bare.code, bare.out]).toEqual([EXIT.usage, ''])
    expect(bare.err).toContain('Say which format: --format ')
    expect(await readdir(cwd)).toEqual([])
  })

  it('writes the kind of the flag where --option names another kind beside it', async () => {
    const printed = await typed(['export', 'lantern-works', '--what', 'definition', '--option', 'what=story', '--out', '-', '--dir', dir])
    expect([printed.code, printed.out]).toEqual([EXIT.ok, app])
  })

  it('says in the row of --format of its help that the kind needs none', async () => {
    const lines = (await typed(['export', '--help'])).out.split('\n')
    const from = lines.findIndex((line) => line.startsWith('  --format <format>'))
    const row = lines.slice(from, lines.findIndex((line, at) => at > from && line.startsWith('  -')))
    expect(row.join(' ')).toContain('yaml with --what definition')
    expect(Math.max(...row.map((line) => line.length))).toBeLessThanOrEqual(100)
  })

  it('refuses an option beside it by its flag where the command line has one', async () => {
    const byFlag = await typed(['export', 'lantern-works', '--what', 'definition', '--scenario', 'Market day', '--format', 'yaml', '--out', '-', '--dir', dir])
    expect([byFlag.code, byFlag.out]).toEqual([EXIT.refused, ''])
    expect(byFlag.err).toContain('The definition is of the drawing and of no run: leave --scenario out.')
    const byKey = await typed(['export', 'lantern-works', '--what', 'definition', '--width', '1810', '--format', 'yaml', '--out', '-', '--dir', dir])
    expect(byKey.code).toBe(EXIT.refused)
    expect(byKey.err).toContain('The definition is written from the main diagram of the whole drawing and takes no option: leave --width out.')
    expect(byKey.err).not.toContain('1810')
  })

  it('refuses a layer and shapes beside it in the sentence of the definition, by what was typed, and says nothing of the value', async () => {
    const cwd = await standingIn('no-layer-no-shapes')
    for (const [option, typedAs] of [[['--layer', 'zinc-thimble'], '--layer'], [['--option', 'shapes=zinc-thimble'], '--option shapes']] as const) {
      const refused = await typed(['export', 'lantern-works', '--what', 'definition', ...option, '--dir', dir], cwd)
      expect([typedAs, refused.code, refused.out]).toEqual([typedAs, EXIT.refused, ''])
      expect(refused.err).toContain(`The definition is written from the main diagram of the whole drawing and takes no option: leave ${typedAs} out.`)
      expect(refused.err).not.toContain('zinc-thimble')
    }
    expect(await readdir(cwd)).toEqual([])
  })

  it('names the flag that was typed where an option of a picture or of a video stands beside it, and no key of the API', async () => {
    const cwd = await standingIn('flag-as-typed')
    for (const [flag, value] of [['--camera', 'top'], ['--view', '2d'], ['--in', 'zinc-thimble'], ['--fps', '12']] as const) {
      const refused = await typed(['export', 'lantern-works', '--what', 'definition', flag, value, '--dir', dir], cwd)
      expect([flag, refused.code, refused.out]).toEqual([flag, EXIT.refused, ''])
      expect(refused.err).toContain(`takes no option: leave ${flag} out.`)
      expect(refused.err).not.toContain('"options.')
    }
    expect(await readdir(cwd)).toEqual([])
  })

  it('is a usage error that leads to --what definition where a name ends .yaml or .yml and nothing says what to export; a screenshot under such a name is refused as before', async () => {
    const cwd = await standingIn('usage')
    for (const name of ['d.yaml', 'e.yml']) {
      const bare = await typed(['export', 'lantern-works', '--out', name, '--dir', dir], cwd)
      expect([name, bare.code]).toEqual([name, EXIT.usage])
      expect(bare.err).toContain(`${notExportedAs('diagram', 'yaml')} As in: --what definition --format yaml.`)
    }
    const picture = await typed(['screenshot', 'lantern-works', '--out', 'f.yml', '--dir', dir], cwd)
    expect(picture.code).toBe(EXIT.usage)
    expect(picture.err).toContain('A screenshot is a .png, .jpg or .webp file; got')
    expect(await readdir(cwd)).toEqual([])
  })

  it('says in the row of the kind of its help what the file holds: the card, the stations, the gates and the slots with what they need', async () => {
    const lines = (await typed(['export', '--help'])).out.split('\n')
    const from = lines.findIndex((line) => line.startsWith('  --what definition'))
    const row = lines.slice(from, lines.indexOf('', from)).join(' ').replace(/\s+/g, ' ')
    for (const held of ['the card', 'the stations', 'the gates', 'the slots with what they need', 'no other option goes with it']) expect(row, held).toContain(held)
    expect(row).not.toMatch(/product/i)
  })

  it('names the kind and every key of the two tables in its help, within the room of the tables of the help', async () => {
    const help = (await typed(['export', '--help'])).out
    const lines = help.split('\n')
    const from = lines.findIndex((line) => line.startsWith('  --what definition'))
    const row = lines.slice(from, lines.indexOf('', from))
    expect(row.length).toBeGreaterThan(0)
    expect(row.join(' ')).toMatch(/definition file.*: yaml$/)
    expect(Math.max(...row.map((line) => line.length))).toBeLessThanOrEqual(109)
    const ofFormats = lines.filter((line) => line.startsWith('  yaml '))
    expect(ofFormats).toHaveLength(1)
    expect(ofFormats[0]).toContain('--what definition')
    expect(ofFormats[0].length).toBeLessThanOrEqual(110)
    const listed = (row: string): string => lines.slice(lines.findIndex((line) => line.startsWith(row))).join('\n').split(/\n  -/)[0]
    for (const format of Object.keys(EXPORT_FORMATS)) expect(listed('  --format <format>'), format).toMatch(new RegExp(`[ ,]${format}(,| or|$|\\n)`))
    for (const what of Object.keys(EXPORT_WHATS)) expect(listed('  --what <what>'), what).toMatch(new RegExp(`[ ,]${what}(,| or| \\(default\\),|$|\\n)`))
    expect(lines[0]).toContain(`--what ${Object.keys(EXPORT_WHATS).join('|')}|open-factory]`)
    expect(help).toMatch(/export \S+ --what definition --out \S+\.definition\.yaml/)
  })
})

describe('export --what definition through a server', () => {
  let server: RunningServer

  beforeAll(async () => {
    const appDir = path.join(root, 'no-app')
    await mkdir(appDir)
    server = await startServer({ dir, port: 0, appDir, agents: false })
    expect(new URL(server.url).hostname).toBe('127.0.0.1')
  })

  afterAll(() => server.close())

  it('says the same lines, which ride the header of the answer, and writes the same bytes', async () => {
    const cwd = await standingIn('through-a-server')
    const printed = await typed(['export', 'two-left-out', '--what', 'definition', '--format', 'yaml', '--out', '-', '--server', server.url], cwd)
    expect(printed.code).toBe(EXIT.ok)
    expect(printed.out).toBe(await fileOfApp(TWO_LEFT_OUT))
    expect(printed.err.split('\n').slice(1)).toEqual(TWO_LEFT_OUT_SAID)
    const unnamed = await typed(['export', 'lantern-works', '--what', 'definition', '--format', 'yaml', '--server', server.url], cwd)
    expect(unnamed.out.split('\n').slice(1)).toEqual([LANTERNS_HOLD])
    expect(await readFile(path.join(cwd, LANTERNS_FILE), 'utf8')).toBe(app)
    const refused = await typed(['export', 'bare-bench', '--what', 'definition', '--format', 'yaml', '--out', '-', '--server', server.url], cwd)
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain(REFUSED.noSlot)
  })

  it('needs no format through a server either: one new file under the name of the app, with the same bytes', async () => {
    const cwd = await standingIn('kind-alone-through-a-server')
    const unnamed = await typed(['export', 'lantern-works', '--what', 'definition', '--server', server.url], cwd)
    expect([unnamed.code, await readdir(cwd)]).toEqual([EXIT.ok, [LANTERNS_FILE]])
    expect(await readFile(path.join(cwd, LANTERNS_FILE), 'utf8')).toBe(app)
  })
})
