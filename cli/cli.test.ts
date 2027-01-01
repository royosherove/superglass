import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { exportReady, EXPORT_READY_MS } from '../server/testing/exportReady'
import { follow } from '../server/testing/follow'
import { asText, packPage, setPage } from '../src/api/packPage'
import { variableNames } from '../src/api/variables.mjs'
import { LOOP_LOGIC_KINDS, LOOP_LOGICS } from '../src/model/loopLogic'
import { packFacts, setFacts } from '../src/model/packFacts'
import type { PackFacts, SetFacts } from '../src/model/packFacts'
import { parseDocument } from '../src/model/validate'
import { fontsOfDeck } from '../src/testing/deckFonts'
import { namesOnSlides } from '../src/testing/deckSlides'
import { NAME, TECH } from '../src/name.mjs'
import { resolveGroup, selectCatalogue } from './commands/catalogue'
import { exportOptions, formatFromFile, OPTIONS_BY_KEY_ALONE } from './commands/output'
import { mcpConfig } from './commands/running'
import { catalogue } from '../src/api'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import { AGENT_NATIVE, startWords } from './host/words'
import type { Io } from './io'
import { skillDir } from './paths'
import { COMMANDS, commandHelp, run, topHelp } from './run'
import { nameFromFile } from './where'

/**
 * The command line, run in-process: each test hands `run` an argument list and a stand-in for the terminal,
 * and looks at what was printed, the exit code and the files.
 */

let root: string

beforeAll(exportReady, EXPORT_READY_MS)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

interface Ran {
  code: number
  out: string
  err: string
  json: () => any
}

/** Runs one command line. Nothing listens on port 1, so no test ever finds a server it was not pointed at. */
async function arch3d(args: string[], options: { cwd?: string; stdin?: string; env?: NodeJS.ProcessEnv } = {}): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => options.stdin ?? '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1', ...options.env },
    cwd: options.cwd ?? root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

async function folder(name: string): Promise<string> {
  const dir = path.join(root, name)
  await mkdir(dir, { recursive: true })
  return dir
}

describe('help', () => {
  it('lists every command, by group', async () => {
    const ran = await arch3d(['--help'])
    expect(ran.code).toBe(EXIT.ok)
    for (const command of COMMANDS) expect(ran.out).toContain(`  ${command.name}`)
    expect(ran.out).toBe(topHelp())
    expect((await arch3d([])).out).toBe(topHelp())
    expect((await arch3d(['help'])).out).toBe(topHelp())
  })

  /** What the help says between its first line and the line of its usage, with the empty line on each side. */
  function underTheFirstLine(): string[] {
    const lines = topHelp().split('\n')
    expect(lines[0]).toBe('superglass: draw software architecture from the command line, and walk around it in 3D.')
    return lines.slice(1, lines.indexOf('Usage: superglass <command> [arguments] [options]'))
  }

  it('says under its first line, in three lines at the most, that an agent drives it by the command line, the MCP server or the skill', () => {
    const [before, ...said] = underTheFirstLine()
    expect([before, said.pop()]).toEqual(['', ''])
    expect(said).toEqual([
      'Superglass is agent-native: an agent drives it by the command line, the MCP server or the skill.',
      'Run superglass start: it finds the agents on this computer and offers to set them up.',
      'An agent reads superglass skill show first; for many diagrams also superglass skill show big-job',
    ])
    for (const line of said) expect(line.length).toBeLessThanOrEqual(100)
    // The first line is the sentence that every start says, read from its one place.
    expect(said[0]).toBe(AGENT_NATIVE)
    expect(startWords.agentNative.startsWith(`${AGENT_NATIVE} `)).toBe(true)
  })

  it('names only commands that are there, as their own help writes them, and only pages that the skill has', () => {
    // A command in these lines is the name, then its words up to a colon, a full stop, a semicolon, the word "first" or the end of the line.
    const typed = new RegExp(`\\b${NAME.command} ([^\\s:.;]+(?: (?!first\\b)[^\\s:.;]+)*)`, 'g')
    const named = [...underTheFirstLine().join('\n').matchAll(typed)].map((match) => match[1].split(' '))
    expect(named.length).toBeGreaterThan(0)
    for (const [name, ...behind] of named) {
      const usage = COMMANDS.find((command) => command.name === name)?.usage.split(/[\s[\]|]+/)
      expect(usage, `"${name}" is a command`).toBeDefined()
      const page = behind[0] === 'show' ? behind.splice(1, 1)[0] : undefined
      if (page !== undefined) expect(existsSync(path.join(skillDir(), `${page}.md`)), `"${page}" is a page of the skill`).toBe(true)
      for (const word of behind) expect(usage, `"${word}" stands in the usage of ${name}`).toContain(word)
    }
  })

  it('has the commands it began with', () => {
    const names = COMMANDS.map((command) => command.name)
    for (const name of ['serve', 'list', 'new', 'show', 'outline', 'catalogue', 'add-shape', 'connect', 'add-layer', 'apply', 'layout', 'export', 'screenshot', 'open', 'mcp', 'skill']) {
      expect(names).toContain(name)
    }
  })

  it.each(COMMANDS.map((command) => [command.name, command] as const))('%s --help shows its usage, its options and examples', async (name, command) => {
    const ran = await arch3d([name, '--help'])
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out).toBe(commandHelp(command))
    expect(ran.out.startsWith(`superglass ${name}`)).toBe(true)
    expect(ran.out).toContain('Examples')
    expect(ran.out).toContain('--help')
    // Every option the command takes is in its help.
    for (const option of Object.keys(command.options)) expect(ran.out).toContain(`--${['arrows', 'update-check'].includes(option) ? `no-${option}` : option}`)
    expect((await arch3d(['help', name])).out).toBe(ran.out)
  })

  it("the help of connect and of update-connector names every kind of logic of the model's table, by the word a file keeps and the words a person reads; update-connector says how it is taken off", async () => {
    const connect = (await arch3d(['connect', '--help'])).out
    const update = (await arch3d(['update-connector', '--help'])).out
    for (const kind of LOOP_LOGIC_KINDS) {
      expect(connect).toContain(`${kind} ("${LOOP_LOGICS[kind].words}")`)
      expect(update).toContain(`${kind} ("${LOOP_LOGICS[kind].words}")`)
    }
    expect(update).toContain('none takes it off')
    expect(connect).not.toContain('none takes it off')
  })

  it('prints the version', async () => {
    expect((await arch3d(['--version'])).out).toMatch(/^\d+\.\d+\.\d+/)
    expect((await arch3d(['--version', '--json'])).json()).toMatchObject({ name: NAME.command })
  })
})

describe('mistakes on the command line exit with 2 and say what to do', () => {
  it('an unknown command', async () => {
    const ran = await arch3d(['conect', 'a', 'b', 'c'])
    expect(ran.code).toBe(EXIT.usage)
    expect(ran.out).toBe('')
    expect(ran.err).toContain('There is no command called "conect". Did you mean "connect"?')
    expect(ran.err).toContain('superglass --help')
  })

  it('an unknown option', async () => {
    const ran = await arch3d(['layout', 'x.superglass.json', '--lyer', 'a'])
    expect(ran.code).toBe(EXIT.usage)
    expect(ran.err).toContain('"layout" has no option "--lyer". Did you mean "--layer"?')
    expect(ran.err).toContain('superglass layout --help')
  })

  it('too few and too many arguments', async () => {
    const few = await arch3d(['connect', 'x.superglass.json', 'A'])
    expect(few.code).toBe(EXIT.usage)
    expect(few.err).toContain('"connect" needs 3 arguments; got 2.')
    const many = await arch3d(['add-layer', 'x.superglass.json', 'Data', 'layer'])
    expect(many.code).toBe(EXIT.usage)
    expect(many.err).toContain('"layer" is one too many')
  })

  it('an option with no value, and an option before the command', async () => {
    expect((await arch3d(['add-shape', 'x.superglass.json', '--label'])).err).toContain('--label needs a value.')
    const early = await arch3d(['--json', 'list'])
    expect(early.code).toBe(EXIT.usage)
    expect(JSON.parse(early.err)).toMatchObject({ exit: EXIT.usage, error: expect.stringContaining('The command comes first') })
  })

  it('options that contradict each other', async () => {
    expect((await arch3d(['connect', 'x.superglass.json', 'A', 'B', '--dashed', '--dotted'])).code).toBe(EXIT.usage)
    expect((await arch3d(['add-layer', 'x.superglass.json', 'L', '--above', 'A', '--bottom'])).code).toBe(EXIT.usage)
    expect((await arch3d(['add-shape', 'x.superglass.json'])).err).toContain('Say what to add')
    expect((await arch3d(['export', 'x.superglass.json'])).err).toContain('Say which format')
    expect((await arch3d(['export', 'x.superglass.json', '--format', 'bmp'])).err).toContain('--format must be one of')
    expect((await arch3d(['screenshot', 'x.superglass.json', '--out', 'x.pdf'])).err).toContain('A screenshot is a .png, .jpg or .webp file')
    expect((await arch3d(['export', 'x.superglass.json', '--format', 'png', '--view', 'iso'])).err).toContain('--view must be 2d or 3d')
  })
})

describe('on a file, with no server', () => {
  let dir: string
  const file = 'factory.superglass.json'

  beforeAll(async () => {
    dir = await folder('file-mode')
  })

  it('builds a diagram from nothing', async () => {
    const created = await arch3d(['new', 'Software factory', '--file', file], { cwd: dir })
    expect(created.code).toBe(EXIT.ok)
    expect(created.out).toContain(`Created ${file} (1 layer, 0 shapes, 0 connectors)`)
    expect(existsSync(path.join(dir, file))).toBe(true)

    expect((await arch3d(['add-layer', file, 'Tools', '--bottom'], { cwd: dir })).out).toContain('Added layer l2')
    expect((await arch3d(['add-layer', file, 'People', '--above', 'Layer 1'], { cwd: dir })).out).toContain('Added layer l3')
    const renamed = await arch3d(['apply', file, '-'], { cwd: dir, stdin: '[{ "op": "updateLayer", "layer": "l1", "name": "Agents" }]' })
    expect(renamed.out).toContain('Updated layer l1')

    const added = await arch3d(['add-shape', file, '--concept', 'developer', '--label', 'Dev', '--layer', 'People'], { cwd: dir })
    expect(added.out.split('\n')).toEqual(['Added shape n1 at 0,0', `${file}: 3 layers, 1 shape, 0 connectors`])
    await arch3d(['add-shape', file, '--concept', 'orchestrator', '--label', 'Planner', '--layer', 'Agents'], { cwd: dir })
    await arch3d(['add-shape', file, '--concept', 'claude-code', '--label', 'Coding agent', '--layer', 'Agents'], { cwd: dir })
    const placed = await arch3d(['add-shape', file, '--kind', 'cylinder', '--label', 'Ledger', '--layer', 'Tools', '--at', '-40,-280', '--size', '200x100x60', '--fill', 'violet', '--json'], { cwd: dir })
    expect(placed.json()).toMatchObject({ file: path.join(dir, file), revision: null, results: [{ op: 'addShape', id: 'n4', position: { x: -40, z: -280 } }], warnings: [] })

    expect((await arch3d(['connect', file, 'Dev', 'Planner', '--label', 'asks'], { cwd: dir })).out).toContain('Added connector e1')
    expect((await arch3d(['connect', file, 'Planner', 'n3', '--dashed', '--routing', 'curved', '--both-ways'], { cwd: dir })).out).toContain('Added connector e2')
    expect((await arch3d(['connect', file, 'Coding agent', 'Ledger', '--no-arrows', '--color', 'orange'], { cwd: dir })).code).toBe(EXIT.ok)
    expect((await arch3d(['layout', file], { cwd: dir })).out).toContain('Arranged 3 layers')

    const { doc } = parseDocument(await readFile(path.join(dir, file), 'utf8'))
    expect(doc.name).toBe('Software factory')
    expect(doc.layers.map((layer) => layer.name)).toEqual(['Tools', 'Agents', 'People'])
    expect(doc.nodes.n4).toMatchObject({ kind: 'cylinder', label: 'Ledger', size: { width: 200, depth: 100, height: 60 }, style: { fill: '#8f7df2' } })
    expect(doc.edges.e2).toMatchObject({ routing: 'curved', style: { dash: 'dashed', arrowStart: 'arrow' } })
    expect(doc.edges.e3.style).toMatchObject({ arrowEnd: 'none', color: '#f08a24' })
  })

  it('reads it back as an outline and as JSON', async () => {
    const outline = await arch3d(['outline', file], { cwd: dir })
    expect(outline.out).toContain('Diagram "Software factory"')
    // The kind a concept is drawn as belongs to the shape theme, so only the concept is checked.
    expect(outline.out).toMatch(/n1 "Dev" \[developer, \w+\]/)
    expect(outline.out).toContain('-> n2 "Planner" on "Agents" (e1 "asks")')
    expect((await arch3d(['outline', file, '--json'], { cwd: dir })).json()).toMatchObject({ file: path.join(dir, file), revision: null, summary: { layers: 3, shapes: 4, connectors: 3 } })

    const shown = await arch3d(['show', file], { cwd: dir })
    expect(shown.out).toBe(await readFile(path.join(dir, file), 'utf8'))
    expect((await arch3d(['show', file, '--json'], { cwd: dir })).json().document).toMatchObject({ format: 'superglass', name: 'Software factory' })
  })

  it('exports what Node can make', async () => {
    const svg = await arch3d(['export', file, '--format', 'svg', '--out', 'out/factory.svg'], { cwd: dir })
    expect(svg.code).toBe(EXIT.ok)
    expect(svg.out).toMatch(/^Wrote .*out\/factory\.svg \(.* kB, rendered in Node\)$/)
    expect(await readFile(path.join(dir, 'out/factory.svg'), 'utf8')).toMatch(/^<svg [^>]*>\s*<title>Software factory<\/title>/)

    const deck = await arch3d(['export', file, '--out', 'out/factory.pptx', '--no-include-inside', '--json'], { cwd: dir })
    expect(deck.json()).toMatchObject({ format: 'pptx', out: path.join(dir, 'out/factory.pptx'), renderer: 'node' })
    expect((await readFile(path.join(dir, 'out/factory.pptx'))).subarray(0, 2).toString()).toBe('PK')

    // Without --out the file takes the diagram's name; with --out - it goes to standard output.
    expect((await arch3d(['export', file, '--format', 'json'], { cwd: dir })).out).toContain(path.join(dir, 'Software factory.superglass.json'))
    const piped = await arch3d(['export', file, '--format', 'svg', '--out', '-', '--option', 'embedFont=false'], { cwd: dir })
    expect(piped.out.startsWith('<svg')).toBe(true)
    expect(piped.err).toContain('to standard output')
    expect((await arch3d(['export', file, '--format', 'svg', '--out', '-', '--json'], { cwd: dir })).code).toBe(EXIT.usage)
  })

  it('sets a deck in the font that --option fontFace names, and the help of export shows the option', async () => {
    const deck = await arch3d(['export', file, '--out', 'out/calibri.pptx', '--no-include-inside', '--option', 'fontFace=Calibri'], { cwd: dir })
    expect(deck.code).toBe(EXIT.ok)
    const fonts = await fontsOfDeck(await readFile(path.join(dir, 'out/calibri.pptx')))
    expect(fonts.theme).toEqual(['Calibri', 'Calibri'])
    expect(fonts.runs).toContain('Calibri')
    expect(fonts.whole).not.toContain('Arial Narrow')
    expect((await arch3d(['export', '--help'], { cwd: dir })).out).toContain('--option fontFace=Calibri')
  })

  it('leaves the title slide and the titles out of a deck with --option slideTitles=false, and the help of export shows the option', async () => {
    const deck = await arch3d(['export', file, '--out', 'out/alone.pptx', '--no-per-layer', '--no-include-inside', '--option', 'slideTitles=false'], { cwd: dir })
    expect(deck.code).toBe(EXIT.ok)
    const [drawing, ...parts] = await namesOnSlides(await readFile(path.join(dir, 'out/alone.pptx')))
    expect(parts).toEqual([])
    expect(drawing.length).toBeGreaterThan(0)
    expect(drawing).not.toContain('Title')
    const refused = await arch3d(['export', file, '--out', 'out/maybe.pptx', '--option', 'slideTitles=maybe'], { cwd: dir })
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('superglass: --option slideTitles must be true or false.')
    expect((await arch3d(['export', '--help'], { cwd: dir })).out).toContain('--option slideTitles=false (pptx: no title slide and no titles on the slides)')
  })

  it('says under "Wrote" which option changed nothing in the file, by the word that it was typed with, and says nothing of one that worked', async () => {
    const written = await arch3d(['export', file, '--format', 'svg', '--out', 'out/said.svg', '--theme', 'light', '--option', 'layerNames=true', '--option', 'embedFont=false'], { cwd: dir })
    expect(written.code).toBe(EXIT.ok)
    expect(written.out.trimEnd().split('\n').slice(1)).toEqual([
      '--theme changed nothing: the colours are those of the drawing. setSettings turns them, with "palette": "dark" or a "background". --option layerNames=true changed nothing: a flat drawing names its layers only where they are laid apart, which --layers-apart does.',
    ])
    const plain = await arch3d(['export', file, '--format', 'svg', '--out', 'out/said.svg', '--option', 'embedFont=false'], { cwd: dir })
    expect(plain.out.trimEnd().split('\n')).toHaveLength(1)
  })

  it('names an option that is for another format by the word that it was typed with, and the file is the one without it', async () => {
    const plain = await arch3d(['export', file, '--format', 'svg', '--out', 'out/plain.svg'], { cwd: dir })
    const asked = await arch3d(['export', file, '--format', 'svg', '--out', 'out/asked.svg', '--width', '800', '--option', 'pageSize=a4', '--option', 'quality=0.5'], { cwd: dir })
    expect([plain.code, asked.code]).toEqual([EXIT.ok, EXIT.ok])
    expect(await readFile(path.join(dir, 'out/asked.svg'), 'utf8')).toBe(await readFile(path.join(dir, 'out/plain.svg'), 'utf8'))
    expect(asked.out.trimEnd().split('\n').slice(1)).toEqual([
      '--width changed nothing: it is for png, jpeg, webp, mp4, webm and gif. Size this file with --scale. --option quality=0.5 changed nothing: it is for jpeg, webp, mp4, webm and gif. --option pageSize=a4 changed nothing: it is for pdf. Size this file with --scale.',
    ])
  })

  it('names the camera of a deck that is made without a browser, and the flag that puts a picture from it in the deck', async () => {
    const deck = await arch3d(['export', file, '--format', 'pptx', '--out', 'out/said.pptx', '--view', '3d', '--camera', 'clearest', '--option', 'framing=view'], { cwd: dir })
    expect(deck.code).toBe(EXIT.ok)
    const why = 'changed nothing: the slides are flat, seen from above. With --include-view the deck opens with a picture of the view.'
    expect(deck.out.trimEnd().split('\n').slice(1)).toEqual([`--view, --camera and --option framing=view ${why}`])
  })

  it('says of the drawing itself and of a text that they hold no picture, by the flags that were typed', async () => {
    const drawing = await arch3d(['export', file, '--format', 'json', '--out', 'out/said.json', '--view', '2d', '--option', 'camera=top'], { cwd: dir })
    expect(drawing.out.trimEnd().split('\n').slice(1)).toEqual(['--view and --option camera=top changed nothing: a JSON file holds the drawing, not a picture of it. Export a picture (png) for that.'])
    const text = await arch3d(['export', file, '--what', 'factory', '--format', 'md', '--out', 'out/said.md', '--camera', 'top'], { cwd: dir })
    expect([text.code, text.out.trimEnd().split('\n').slice(1)]).toEqual([EXIT.ok, ['--camera changed nothing: a Markdown file holds words, not a picture of the drawing.']])
  })

  it('shows --option layerNames=false in the help of export, and every option that the row of --option names is one that the page of the API has for an export', async () => {
    const help = (await arch3d(['export', '--help'], { cwd: dir })).out
    const from = help.indexOf('  --option <key=value>')
    const row = help.slice(from, help.indexOf('\n\n', from))
    expect(row).toContain('--option layerNames=false')
    expect(row).toContain('--option runNumbers=false')
    const api = await readFile(path.resolve(__dirname, '../docs/api.md'), 'utf8')
    /** A part of the page: from its heading to the next heading of that level. */
    const part = (heading: string): string => api.slice(api.indexOf(`\n## ${heading}\n`)).split('\n## ')[1]
    const page = part('Exports') + part('Looking at part of a diagram')
    const shown = [...row.matchAll(/--option (\w+)[=.]/g)].map((found) => found[1])
    expect(shown).toHaveLength(14)
    for (const key of [...shown, ...OPTIONS_BY_KEY_ALONE]) {
      expect(row).toContain(key)
      expect(page).toContain(`\`${key}\``)
    }
  })

  it('places a shape of a pack that is installed in the workspace named by --dir: in a new drawing with operations, by add-shape and by apply; a dry run places nothing', async () => {
    const boatyard = path.join(dir, 'boatyard')
    await mkdir(path.join(boatyard, 'packs', 'ropewalk', 'shapes'), { recursive: true })
    await writeFile(path.join(boatyard, 'packs', 'ropewalk', 'superglass-pack.json'), JSON.stringify({ format: 'superglass-pack', version: 1, name: 'The ropewalk', about: 'Made up for a row.', brings: { shapes: { contract: 1 } } }))
    await writeFile(path.join(boatyard, 'packs', 'ropewalk', 'shapes', 'spool.json'), JSON.stringify({ name: 'Spool', hint: 'Winds the rope', group: 'Work and code', kind: 'cylinder' }))
    const spool = 'x-ropewalk.spool'
    const made = await arch3d(['new', 'Rigging', '--from-ops', '-', '--dir', boatyard], { stdin: JSON.stringify([{ op: 'addShape', concept: spool }]) })
    expect([made.code, made.err]).toEqual([0, ''])
    expect((await arch3d(['add-shape', 'rigging', '--concept', spool, '--label', 'Second', '--dir', boatyard])).code).toBe(0)
    const tried = await arch3d(['apply', 'rigging', '-', '--dry-run', '--dir', boatyard], { stdin: JSON.stringify([{ op: 'addShape', concept: spool, label: 'Tried' }]) })
    expect(tried.code).toBe(0)
    expect((await arch3d(['apply', 'rigging', '-', '--dir', boatyard], { stdin: JSON.stringify([{ op: 'addShape', concept: spool, label: 'Third' }]) })).code).toBe(0)
    const written = JSON.parse(await readFile(path.join(boatyard, 'rigging.superglass.json'), 'utf8')) as { nodes: Record<string, { label: string; concept?: string; kind: string }> }
    expect(Object.values(written.nodes).map(({ label, concept, kind }) => [label, concept, kind])).toEqual([['Spool', spool, 'cylinder'], ['Second', spool, 'cylinder'], ['Third', spool, 'cylinder']])
    const wrong = await arch3d(['add-shape', 'rigging', '--concept', 'x-ropewalk.reel', '--dir', boatyard])
    expect(wrong.code).toBe(EXIT.refused)
    expect(wrong.err).toContain('(a pack "ropewalk"), and the pack "ropewalk" is read and has no such shape. The packs of the workspace and the ids of their shapes are listed by the catalogue command ("superglass catalogue --packs", then "--pack <folder>"), the get_catalogue tool ("packs", then "pack") and GET /api/packs.')
    const listed = await arch3d(['catalogue', '--pack', 'ropewalk', '--dir', boatyard])
    expect(listed.out).toContain(spool)
  })

  it('refuses what cannot be applied, changes nothing, and exits with 4', async () => {
    const before = await readFile(path.join(dir, file), 'utf8')
    const typo = await arch3d(['connect', file, 'Dev', 'Plannr'], { cwd: dir })
    expect(typo.code).toBe(EXIT.refused)
    expect(typo.err).toContain('superglass: "to" "Plannr" is not the id or the label of a shape in the diagram. Did you mean "Planner"?')
    const copied = await arch3d(['add-shape', file, '--concept', 'x-acme.router'], { cwd: dir })
    expect(copied.code).toBe(EXIT.refused)
    expect(copied.err).toContain('"concept" "x-acme.router" has the form of the id of a shape from a pack in the workspace\'s "packs" folder (a pack "acme"), and no pack is read here. Packs are read for a diagram in a workspace: work against a server or with "--dir".')
    const batch = await arch3d(['apply', file, '-', '--json'], { cwd: dir, stdin: '[{"op":"layout"},{"op":"addShape","concept":"servce"}]' })
    expect(batch.code).toBe(EXIT.refused)
    expect(JSON.parse(batch.err)).toMatchObject({ exit: EXIT.refused, opIndex: 1, error: expect.stringContaining('ops[1] (addShape)') })
    expect(await readFile(path.join(dir, file), 'utf8')).toBe(before)
    expect((await arch3d(['apply', file, '-', '--if-revision', '3'], { cwd: dir, stdin: '[]' })).err).toContain('--if-revision needs a running server')
  })

  it('refuses operations that come with a field beside "ops", and writes nothing', async () => {
    const before = await readFile(path.join(dir, file), 'utf8')
    const stdin = '{"ops":[{"op":"addShape","concept":"service"}],"dryRun":true}'
    const tried = await arch3d(['apply', file, '-'], { cwd: dir, stdin })
    expect(tried.code).toBe(EXIT.usage)
    expect(tried.err).toContain('Standard input holds "dryRun" beside "ops"')
    expect(tried.err).toContain('"apply" takes --dry-run.')
    const made = await arch3d(['new', file, '--force', '--from-ops', '-'], { cwd: dir, stdin })
    expect(made.code).toBe(EXIT.usage)
    expect(made.err).toContain('Standard input holds "dryRun" beside "ops"')
    expect(await readFile(path.join(dir, file), 'utf8')).toBe(before)
  })

  it('reports warnings on standard error, and in the JSON', async () => {
    const twice = await arch3d(['connect', file, 'Dev', 'Planner'], { cwd: dir })
    expect(twice.code).toBe(EXIT.ok)
    expect(twice.err).toMatch(/^Warning: .*were already connected \(e1\)/)
    const json = await arch3d(['add-shape', file, '--label', 'Dev', '--json'], { cwd: dir })
    expect(json.err).toBe('')
    expect(json.json().warnings[0]).toContain('already exists')
  })

  it('does not overwrite a file, a missing file is exit 3, a file that is not a diagram is exit 4', async () => {
    const again = await arch3d(['new', 'Other', '--file', file], { cwd: dir })
    expect(again.code).toBe(EXIT.refused)
    expect(again.err).toContain('already exists. Use --force')
    expect((await arch3d(['new', file, '--force', '--from-ops', '-'], { cwd: dir, stdin: '[{"op":"addShape","concept":"service"}]' })).out).toContain('1 layer, 1 shape')
    expect(parseDocument(await readFile(path.join(dir, file), 'utf8')).doc.name).toBe('Factory')

    expect((await arch3d(['outline', 'nope.superglass.json'], { cwd: dir })).code).toBe(EXIT.notFound)
    await writeFile(path.join(dir, 'notes.json'), '{"hello":"world"}')
    const wrong = await arch3d(['outline', './notes.json'], { cwd: dir })
    expect(wrong.code).toBe(EXIT.refused)
    expect(wrong.err).toContain('cannot be opened')
    expect((await arch3d(['delete', './notes.json'], { cwd: dir })).code).toBe(EXIT.refused)
    expect(existsSync(path.join(dir, 'notes.json'))).toBe(true)
    expect((await arch3d(['open', file, '--print'], { cwd: dir })).code).toBe(EXIT.unavailable)
  })

  it('connects a shape to itself: one shape named twice makes a loop in the file, and the command says so', async () => {
    const loops = 'loops.superglass.json'
    await arch3d(['new', 'Loops', '--file', loops], { cwd: dir })
    await arch3d(['add-shape', loops, '--kind', 'roundedBox', '--label', 'Tests'], { cwd: dir })
    const looped = await arch3d(['connect', loops, 'Tests', 'Tests'], { cwd: dir })
    expect(looped.code).toBe(EXIT.ok)
    expect(looped.out).toContain('Connected "Tests" to itself (e1).')
    const { doc } = parseDocument(await readFile(path.join(dir, loops), 'utf8'))
    expect(doc.edges.e1).toMatchObject({ source: { nodeId: 'n1', side: 'auto' }, target: { nodeId: 'n1', side: 'auto' } })
    expect((await arch3d(['outline', loops], { cwd: dir })).out).toContain('-> itself (e1')
  })

  it('says the logic of a loop by apply: the file keeps the word, the command says what was laid, the outline names it, and a word that is neither of the two is refused', async () => {
    const whiles = 'whiles.superglass.json'
    await arch3d(['new', 'Whiles', '--file', whiles], { cwd: dir })
    await arch3d(['add-shape', whiles, '--kind', 'roundedBox', '--label', 'Tests'], { cwd: dir })
    await arch3d(['connect', whiles, 'Tests', 'Tests'], { cwd: dir })
    const kept = async () => parseDocument(await readFile(path.join(dir, whiles), 'utf8'))
    const said = await arch3d(['apply', whiles, '-'], { cwd: dir, stdin: '[{ "op": "updateConnector", "connector": "e1", "logic": "while" }]' })
    expect(said.code).toBe(EXIT.ok)
    expect(said.out).toContain('Updated e1 ("Tests" to itself): it says "while". The connector is a hand-off now: work comes round again when "Tests" (n1) ends as failed.')
    expect((await kept()).warnings).toEqual([])
    expect((await kept()).doc.edges.e1).toMatchObject({ logic: 'while', factory: { role: 'flow', on: 'failed' } })
    expect((await arch3d(['outline', whiles], { cwd: dir })).out).toContain('logic while)')
    const refused = await arch3d(['apply', whiles, '-'], { cwd: dir, stdin: '[{ "op": "updateConnector", "connector": "e1", "logic": "until" }]' })
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('"logic" must be one of "while", "recursive", not "until".')
    const off = await arch3d(['apply', whiles, '-'], { cwd: dir, stdin: '[{ "op": "updateConnector", "connector": "e1", "logic": null }]' })
    expect(off.out).toContain('Updated e1 ("Tests" to itself): it no longer says "while".')
    expect(Object.hasOwn((await kept()).doc.edges.e1, 'logic')).toBe(false)
  })

  describe('--logic on connect and on update-connector', () => {
    /** A drawing in a file of its own: the shapes "Tests" (n1) and "Merge" (n2), joined by e1. */
    async function twoShapes(name: string): Promise<string> {
      const drawing = `${name}.superglass.json`
      await arch3d(['new', name, '--file', drawing], { cwd: dir })
      for (const label of ['Tests', 'Merge']) await arch3d(['add-shape', drawing, '--kind', 'roundedBox', '--label', label], { cwd: dir })
      await arch3d(['connect', drawing, 'Tests', 'Merge'], { cwd: dir })
      return drawing
    }
    const edges = async (drawing: string) => parseDocument(await readFile(path.join(dir, drawing), 'utf8')).doc.edges
    /** What the operation says of a word that is no kind: made from the model's table, as the operation makes it. */
    const noKind = (word: string): string => `"logic" must be one of ${LOOP_LOGIC_KINDS.map((kind) => `"${kind}"`).join(', ')}, not "${word}".`
    const ONLY_ON_A_LOOP = 'A connector says its logic only where it joins a shape to itself.'

    it('the word reaches the operation from both commands: the file keeps it, and the answer says what the operation laid', async () => {
      const drawing = await twoShapes('logic-reaches')
      const made = await arch3d(['connect', drawing, 'Tests', 'Tests', '--logic', 'recursive'], { cwd: dir })
      expect(made.code).toBe(EXIT.ok)
      expect(made.out).toContain('Connected "Tests" to itself (e2): it says "recursive".')
      expect((await edges(drawing)).e2.logic).toBe('recursive')
      const changed = await arch3d(['update-connector', drawing, 'e2', '--logic', 'while'], { cwd: dir })
      expect(changed.code).toBe(EXIT.ok)
      expect(changed.out).toContain('Updated e2 ("Tests" to itself): it says "while". The connector is a hand-off now: work comes round again when "Tests" (n1) ends as failed.')
      expect((await edges(drawing)).e2).toMatchObject({ logic: 'while', factory: { role: 'flow', on: 'failed' } })
    })

    it("a word that is no kind is refused in the operation's own sentence by both commands, and nothing is laid", async () => {
      const drawing = await twoShapes('logic-no-kind')
      for (const word of ['until', 'none']) {
        const made = await arch3d(['connect', drawing, 'Tests', 'Tests', '--logic', word], { cwd: dir })
        expect(made.code).toBe(EXIT.refused)
        expect(made.err).toContain(noKind(word))
      }
      expect(Object.keys(await edges(drawing))).toEqual(['e1'])
      await arch3d(['connect', drawing, 'Tests', 'Tests'], { cwd: dir })
      const changed = await arch3d(['update-connector', drawing, 'e2', '--logic', 'until'], { cwd: dir })
      expect(changed.code).toBe(EXIT.refused)
      expect(changed.err).toContain(noKind('until'))
      expect(Object.hasOwn((await edges(drawing)).e2, 'logic')).toBe(false)
    })

    it("a logic on a connector between two shapes is refused in the operation's own sentence by both commands", async () => {
      const drawing = await twoShapes('logic-two-shapes')
      const made = await arch3d(['connect', drawing, 'Merge', 'Tests', '--logic', 'while'], { cwd: dir })
      expect(made.code).toBe(EXIT.refused)
      expect(made.err).toContain(`"logic" cannot be said here: "from" and "to" are two shapes ("Merge" (n2) and "Tests" (n1)). ${ONLY_ON_A_LOOP}`)
      const changed = await arch3d(['update-connector', drawing, 'e1', '--logic', 'while'], { cwd: dir })
      expect(changed.code).toBe(EXIT.refused)
      expect(changed.err).toContain(`"logic" cannot be said here: e1 joins two shapes ("Tests" (n1) and "Merge" (n2)). ${ONLY_ON_A_LOOP}`)
      expect(Object.keys(await edges(drawing))).toEqual(['e1'])
    })

    it("update-connector --logic none takes a loop's logic off, as the operation's null does", async () => {
      const drawing = await twoShapes('logic-off')
      await arch3d(['connect', drawing, 'Tests', 'Tests', '--logic', 'recursive'], { cwd: dir })
      const off = await arch3d(['update-connector', drawing, 'Tests', 'Tests', '--logic', 'none'], { cwd: dir })
      expect(off.code).toBe(EXIT.ok)
      expect(off.out).toContain('Updated e2 ("Tests" to itself): it no longer says "recursive".')
      expect(Object.hasOwn((await edges(drawing)).e2, 'logic')).toBe(false)
    })

    it('update-connector with nothing to change names --logic among what it changes', async () => {
      const drawing = await twoShapes('logic-nothing-asked')
      expect((await arch3d(['update-connector', drawing, 'e1'], { cwd: dir })).err).toContain('--color, --logic, --reverse or --remove.')
    })
  })
})

describe('on a workspace folder, with no server', () => {
  let dir: string

  beforeAll(async () => {
    dir = await folder('folder-mode')
  })

  it('creates, lists, changes and deletes diagrams by id', async () => {
    expect((await arch3d(['list'], { cwd: dir })).out).toContain('No diagrams yet in')
    const created = await arch3d(['new', 'Checkout flow', '--from-ops', '-', '--json'], { cwd: dir, stdin: '[{"op":"addShape","concept":"gateway","label":"API"}]' })
    expect(created.json()).toMatchObject({ id: 'checkout-flow', file: path.join(dir, 'diagrams', 'checkout-flow.superglass.json'), revision: null, results: [{ op: 'addShape', id: 'n1' }] })
    expect(existsSync(path.join(dir, 'diagrams', 'checkout-flow.superglass.json'))).toBe(true)

    // By id, and by name.
    expect((await arch3d(['add-shape', 'checkout-flow', '--concept', 'service', '--label', 'Orders'], { cwd: dir })).out).toContain('2 shapes')
    expect((await arch3d(['connect', 'Checkout flow', 'API', 'Orders', '--json'], { cwd: dir })).json()).toMatchObject({ id: 'checkout-flow', results: [{ op: 'connect', id: 'e1' }] })
    const listed = await arch3d(['list'], { cwd: dir })
    expect(listed.out).toMatch(/checkout-flow\s+Checkout flow\s+1\s+2\s+1/)
    expect((await arch3d(['list', '--json'], { cwd: dir })).json().diagrams).toHaveLength(1)

    // --dir and SUPERGLASS_DIR name the folder from anywhere.
    expect((await arch3d(['outline', 'checkout-flow', '--dir', path.join(dir, 'diagrams')])).out).toContain('"Orders"')
    expect((await arch3d(['outline', 'checkout-flow'], { env: { SUPERGLASS_DIR: path.join(dir, 'diagrams') } })).out).toContain('"Orders"')

    expect((await arch3d(['new', 'Other', '--id', 'checkout-flow'], { cwd: dir })).code).toBe(EXIT.refused)
    expect((await arch3d(['outline', 'no-such'], { cwd: dir })).code).toBe(EXIT.notFound)
    // Revisions are a server's: without one, asking for a revision is a mistake rather than a silent pass.
    expect((await arch3d(['apply', 'checkout-flow', '-', '--if-revision', '1'], { cwd: dir, stdin: '[{"op":"layout"}]' })).code).toBe(EXIT.usage)
    expect((await arch3d(['apply', 'checkout-flow', '-'], { cwd: dir, stdin: '[{"op":"layout"}]' })).out).not.toContain('revision')
    expect((await arch3d(['export', 'checkout-flow', '--out', 'flow.svg'], { cwd: dir })).code).toBe(EXIT.ok)
    expect((await arch3d(['delete', 'checkout-flow'], { cwd: dir })).out).toContain('Deleted')
    expect(existsSync(path.join(dir, 'diagrams', 'checkout-flow.superglass.json'))).toBe(false)
  })

  it('status says there is no server, and exits with 5', async () => {
    const ran = await arch3d(['status', '--json'], { cwd: dir })
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.json()).toEqual({ running: false, url: 'http://127.0.0.1:1', folder: path.join(dir, 'diagrams'), usedByCommandsHere: false })
  })

  it('status names the folder of the variable where no server answers, under today\'s name before the earlier one', async () => {
    const [todays, earlier] = variableNames('DIR')
    const folderSaid = async (env: NodeJS.ProcessEnv): Promise<unknown> => (await arch3d(['status', '--json'], { cwd: dir, env })).json().folder
    expect(await folderSaid({ [earlier]: 'of-before' })).toBe(path.join(dir, 'of-before'))
    expect(await folderSaid({ [todays]: 'of-today', [earlier]: 'of-before' })).toBe(path.join(dir, 'of-today'))
  })

  it('a server that was asked for and is not there is exit 5', async () => {
    const ran = await arch3d(['list', '--server', 'http://127.0.0.1:1'])
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.err).toContain('No Superglass server is answering at http://127.0.0.1:1 (given with --server)')
    expect((await arch3d(['list'], { env: { SUPERGLASS_SERVER: '127.0.0.1:1' } })).err).toContain('from SUPERGLASS_SERVER')
    expect((await arch3d(['list', '--server', 'ftp://nope'])).code).toBe(EXIT.usage)
  })

  it('a server that the variable names under today\'s word and that is not there is exit 5, and the sentence says the name that was set', async () => {
    const [todays, earlier] = variableNames('SERVER')
    const ran = await arch3d(['list'], { env: { [todays]: '127.0.0.1:1', [earlier]: '127.0.0.1:2' } })
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.err).toContain(`No Superglass server is answering at http://127.0.0.1:1 (from ${todays})`)
  })
})

describe('against a running server', () => {
  let running: RunningServer
  let dir: string
  let server: string[]

  beforeAll(async () => {
    dir = await folder('server-mode')
    const appDir = await folder('server-app')
    await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>')
    running = await startServer({ dir: path.join(dir, 'workspace'), port: 0, appDir, watch: false })
    server = ['--server', running.url]
  })

  afterAll(async () => {
    await running.close()
  })

  it('does the same things over the API', async () => {
    const status = await arch3d(['status', ...server, '--json'])
    expect(status.code).toBe(EXIT.ok)
    expect(status.json()).toMatchObject({ running: true, url: running.url, workspace: running.workspace.dir, app: true })

    const created = await arch3d(['new', 'Checkout', ...server, '--json'])
    expect(created.json()).toMatchObject({ id: 'checkout', server: running.url, revision: 1, url: `${running.url}/?doc=checkout` })
    expect((await arch3d(['add-shape', 'checkout', '--concept', 'service', '--label', 'Orders', ...server])).out).toBe(
      `Added shape n1 at 0,0\n"checkout" on ${running.url}: 1 layer, 1 shape, 0 connectors (revision 2)`,
    )
    await arch3d(['add-shape', 'Checkout', '--concept', 'database', '--label', 'Orders DB', ...server])
    expect((await arch3d(['connect', 'checkout', 'Orders', 'Orders DB', '--label', 'SQL', ...server, '--json'])).json()).toMatchObject({ id: 'checkout', revision: 4, results: [{ op: 'connect', id: 'e1' }] })
    expect((await arch3d(['layout', 'checkout', ...server])).code).toBe(EXIT.ok)

    // The server is where the work happened: its workspace has the file, and everyone watching was told who did it.
    const stored = await running.workspace.get('checkout')
    expect(Object.values(stored.document.nodes).map((node) => node.label)).toEqual(['Orders', 'Orders DB'])
    expect((await arch3d(['list', ...server])).out).toContain(`1 diagram on ${running.url}`)
    expect((await arch3d(['outline', 'checkout', ...server])).out).toContain('-> n2 "Orders DB" (e1 "SQL")')
    expect((await arch3d(['show', 'checkout', ...server, '--json'])).json()).toMatchObject({ id: 'checkout', revision: stored.revision })
  })

  it('says of a new diagram that it is not opened yet, with the command that opens it and its address', async () => {
    const made = await arch3d(['new', 'Seen first', ...server])
    expect([made.code, made.out.split('\n')]).toEqual([
      EXIT.ok,
      [`Created "seen-first" on ${running.url} (1 layer, 0 shapes, 0 connectors)`, `Not opened yet. Open it with: ${commandName()} open "seen-first" --server "${running.url}", or give this address: ${running.url}/?doc=seen-first`],
    ])
    // The rows after this one find the workspace as they left it.
    await arch3d(['delete', 'seen-first', ...server])
  })

  it('says of a new diagram that the open app adds it as a tab, with its address and no command, where a tab of the app was told of it', async () => {
    const tab = await follow(running.url, null, 'browser-abc123')
    try {
      const made = await arch3d(['new', 'Seen in a tab', ...server])
      expect([made.code, made.out.split('\n')]).toEqual([
        EXIT.ok,
        [
          `Created "seen-in-a-tab" on ${running.url} (1 layer, 0 shapes, 0 connectors)`,
          `The open app adds it as a tab behind the one in front, up to 4 new tabs at a time: click its tab to see it. Address: ${running.url}/?doc=seen-in-a-tab`,
        ],
      ])
      expect((await arch3d(['new', 'Seen in a tab', ...server, '--json'])).json()).toMatchObject({ id: 'seen-in-a-tab-2', tabsTold: 1 })
    } finally {
      tab.close()
    }
    for (const id of ['seen-in-a-tab', 'seen-in-a-tab-2']) await arch3d(['delete', id, ...server])
  })

  it('honours --if-revision, and passes the server\'s refusals on', async () => {
    const stale = await arch3d(['apply', 'checkout', '-', '--if-revision', '1', ...server, '--json'], { stdin: '[{"op":"layout"}]' })
    expect(stale.code).toBe(EXIT.refused)
    expect(JSON.parse(stale.err)).toMatchObject({ exit: EXIT.refused, revision: expect.any(Number), error: expect.stringContaining('has changed since revision 1') })
    expect((await arch3d(['connect', 'checkout', 'Orders', 'Nowhere', ...server])).err).toContain('"to" "Nowhere" is not the id or the label of a shape')
    const missing = await arch3d(['outline', 'no-such', ...server])
    expect(missing.code).toBe(EXIT.notFound)
    expect(missing.err).toContain('There is no diagram called "no-such"')
    expect((await arch3d(['new', 'Again', '--id', 'checkout', ...server])).code).toBe(EXIT.refused)
  })

  it('exports through the server and prints the address of the app', async () => {
    const out = path.join(dir, 'checkout.svg')
    expect((await arch3d(['export', 'checkout', '--out', out, ...server, '--json'])).json()).toMatchObject({ format: 'svg', out, renderer: 'node', mime: 'image/svg+xml' })
    expect(await readFile(out, 'utf8')).toContain('<title>Checkout</title>')

    const opened = await arch3d(['open', 'checkout', '--view', '2d', ...server])
    expect(opened.out).toBe(`${running.url}/?doc=checkout&mode=2d`)
    expect((await arch3d(['open', 'checkout', '--print', ...server, '--json'])).json()).toMatchObject({ url: `${running.url}/?doc=checkout`, opened: false })
    expect((await arch3d(['open', 'no-such', ...server])).code).toBe(EXIT.notFound)
    // A file in the folder the server serves has an address too.
    const viaFile = await arch3d(['open', path.join(running.workspace.dir, 'checkout.superglass.json'), '--print'], { env: { SUPERGLASS_SERVER: running.url } })
    expect(viaFile.out).toBe(`${running.url}/?doc=checkout`)
  })

  it('an export through the server is refused a path in the server\'s workspace that would give a diagram a second file', async () => {
    const { written, read } = TECH.drawing
    const there = `checkout${written}`
    const out = path.join(running.workspace.dir, `checkout${read.find((end) => end !== written)}`)
    const refused = await arch3d(['export', 'checkout', '--out', out, ...server])
    expect([refused.code, refused.err]).toEqual([
      EXIT.refused,
      `${NAME.command}: "checkout" already has a file in the workspace, ${there}, and the workspace opens no diagram that has two files: export to another name or folder, or to ${there}, which replaces what that file holds.`,
    ])
    expect(existsSync(out)).toBe(false)
  })

  it('serve says so when the server is already running, instead of failing', async () => {
    const again = await arch3d(['serve', '--port', String(running.port), '--json'])
    expect(again.code).toBe(EXIT.ok)
    expect(again.json()).toMatchObject({ url: running.url, started: false })
    const other = await arch3d(['serve', '--port', String(running.port), '--dir', path.join(dir, 'elsewhere')])
    expect(other.code).toBe(EXIT.refused)
    expect(other.err).toContain('is already running')
  })

  it('deletes', async () => {
    expect((await arch3d(['delete', 'checkout', ...server])).out).toBe(`Deleted "checkout" on ${running.url}`)
    expect(await running.workspace.list()).toEqual([])
  })
})

describe('catalogue', () => {
  const PACKS = packFacts()
  const SETS = setFacts()

  it('lists kinds and concepts with no server', async () => {
    const all = await arch3d(['catalogue', '--all'])
    expect(all.code).toBe(EXIT.ok)
    expect(all.out).toContain('Shape kinds (--kind)')
    expect(all.out).toMatch(/roundedBox\s+160x80x28/)
    expect(all.out).toMatch(/Architecture\n\s+CONCEPT/)
    expect(all.out).toMatch(/claude-code\s+\w+\s+\d+x\d+\s+#[0-9a-f]{6}\s+Claude as a coding agent/)
    for (const whole of [['catalogue', '--json'], ['catalogue', '--all', '--json']]) expect((await arch3d(whole)).json()).toEqual(JSON.parse(JSON.stringify(catalogue())))
  })

  it('filters by section and by words', async () => {
    const group = await arch3d(['catalogue', '--group', 'arch', '--json'])
    expect(group.json().groups).toEqual(['Architecture'])
    expect(group.json().concepts.map((c: { id: string }) => c.id)).toContain('database')
    expect(group.json().kinds).toEqual([])
    const search = await arch3d(['catalogue', '--search', 'vector store'])
    expect(search.out).toContain('Concepts matching "vector store"')
    expect(search.out).toContain('rag-db')
    expect((await arch3d(['catalogue', '--kinds', '--json'])).json().concepts).toEqual([])
    expect((await arch3d(['catalogue', '--search', 'zzzz'])).out).toContain('Nothing in the catalogue matches')
    const unknown = await arch3d(['catalogue', '--group', 'Wizards'])
    expect(unknown.code).toBe(EXIT.usage)
    expect(unknown.err).toContain('There is no concept section called "Wizards". Sections: Agents')
  })

  it('--packs lists every folder of builtin/ but aws, whose shapes are rows of a table: a pack of shapes with its name, its count of shapes and its sentence, then each icon set', async () => {
    const listed = await arch3d(['catalogue', '--packs'])
    expect(listed.code).toBe(EXIT.ok)
    const lines = listed.out.split('\n')
    expect(lines.slice(0, 3)).toEqual(['Packs (--pack)', '', 'FOLDER             NAME                   SHAPES    WHAT IT IS'])
    expect(lines).toContain('c4                 C4 model               10        The C4 model as shapes, from a person and a software system down to a component, with a boundary and deployment nodes.')
    expect(lines).toContain('tiles              Icon tiles             icon set  Coloured tiles with a bold symbol, in the manner of cloud architecture icons.')
    const folders = (await readdir(path.resolve(import.meta.dirname, '../builtin'), { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    expect(lines.slice(3, -2).map((line) => line.split(' ')[0]).sort()).toEqual(folders.filter((folder) => folder !== 'aws').sort())
    expect(lines.at(-1)).toBe(`${PACKS.length} packs of shapes and ${SETS.length} icon sets. What one is and what each of its shapes means: npx superglass catalogue --pack <folder>`)
    const { packs, sets } = (await arch3d(['catalogue', '--packs', '--json'])).json()
    expect(packs).toContainEqual({ id: 'c4', name: 'C4 model', shapes: 10, about: 'The C4 model as shapes, from a person and a software system down to a component, with a boundary and deployment nodes.' })
    expect(sets.map((set: { id: string }) => set.id)).toEqual(SETS.map((set) => set.id))
  })

  it('--pack prints the page of one pack as text, by its folder or by its name with capitals not counted, and the page of an icon set', async () => {
    const c4 = await arch3d(['catalogue', '--pack', 'c4'])
    expect(c4.code).toBe(EXIT.ok)
    expect(c4.out).toBe(asText(packPage(PACKS.find((pack) => pack.id === 'c4') as PackFacts), 'c4', 'npx superglass'))
    expect(c4.out.split('\n').slice(0, 3)).toEqual(['C4 model', '', 'The C4 model as shapes, from a person and a software system down to a component, with a boundary and deployment nodes.'])
    expect(c4.out).toContain('\n- In the simple UI: the button "Shape…", under C4 model.\n- In the advanced UI: the Library, under C4 model.\n')
    expect(c4.out).toMatch(/\n- Packs with shapes of the same category: Abstract bindings \(`abstract`\), Architecture \(`architecture`\)[,.]/)
    expect(c4.out).toContain('\n- C4 person (`c4-person`): Someone using the system you describe.\n  - Outline: person. Label: Person. Starts work when a diagram runs. Also found by: user actor role persona customer.\n')
    for (const written of ['C4 model', 'c4 MODEL', ' C4 ']) expect((await arch3d(['catalogue', '--pack', written])).out, written).toBe(c4.out)
    const tiles = await arch3d(['catalogue', '--pack', 'tiles'])
    expect(tiles.out).toBe(asText(setPage(SETS.find((set) => set.id === 'tiles') as SetFacts), 'tiles', 'npx superglass'))
    expect(tiles.out).toContain('\n- Its id is `tiles`. A new diagram starts with this set.\n')
    expect(tiles.out).not.toContain('<img')
    expect((await arch3d(['catalogue', '--pack', 'icon TILES'])).out).toBe(tiles.out)
    expect((await arch3d(['catalogue', '--pack', 'c4', '--json'])).json().pack).toMatchObject({ id: 'c4', name: 'C4 model', shapes: expect.arrayContaining([expect.objectContaining({ id: 'c4-person', label: 'Person', starts: true })]) })
    expect((await arch3d(['catalogue', '--pack', 'tiles', '--json'])).json().set).toMatchObject({ id: 'tiles', name: 'Icon tiles' })
  })

  it('the page that --pack prints writes each command as it is typed in the folder the person stands in, leaves out the item that names --pack itself, and ends by saying whose folder its files are in', async () => {
    const c4 = (await arch3d(['catalogue', '--pack', 'c4'])).out
    expect(c4).toMatch(/\n- Pack `c4`: \d+ shapes, all in the category Architecture \(`npx superglass catalogue --group Architecture`\)\. `--group` lists a whole category, from every pack\.\n- In the simple UI: [^\n]+\n- In the advanced UI: the Library, under C4 model\.\n- To add a shape by its id: `npx superglass add-shape <diagram> --concept c4-person`\. `<diagram>` is a diagram's id or name, or a file; `npx superglass new <name>` makes one\.\n- As an operation \[docs\/api\.md#operations\] from a terminal: `echo '[^']+' \| npx superglass apply <diagram> -`\.\n/)
    expect(c4).toContain('\n- All packs: `npx superglass catalogue --packs`.\n')
    expect(c4).not.toMatch(/`superglass |From a terminal/)
    expect(c4.endsWith('\n\nFiles in square brackets, and paths that begin builtin/, are in the Superglass folder, which is not always the folder you are in.')).toBe(true)
    const notation = (await arch3d(['catalogue', '--pack', 'notation'])).out
    expect(notation).toContain(`- To switch a diagram to it: \`echo '[{"op":"setSettings","shapeTheme":"notation"}]' | npx superglass apply <diagram> -\` (setSettings [docs/api.md#setsettings]).\n`)
    expect(notation).toContain('- How to read its pictures: builtin/notation/GRAMMAR.md.\n')
    expect(notation).toMatch(/, one file a shape: `builtin\/notation\/iconSet\/<shape id>\.svg`\.\n/)
    expect(notation).not.toMatch(/`superglass |\| superglass |`iconSet\//)
    expect(notation.endsWith('folder, which is not always the folder you are in.')).toBe(true)
  })

  it('--no-packs asks for no list of the packs, and --no-kinds beside --pack or --packs is not refused', async () => {
    expect((await arch3d(['catalogue', '--no-packs'])).out).toBe((await arch3d(['catalogue'])).out)
    expect((await arch3d(['catalogue', '--no-packs', '--group', 'Architecture'])).out).toBe((await arch3d(['catalogue', '--group', 'Architecture'])).out)
    expect((await arch3d(['catalogue', '--no-packs', '--json'])).json()).not.toHaveProperty('packs')
    expect((await arch3d(['catalogue', '--pack', 'c4', '--no-kinds'])).out).toBe((await arch3d(['catalogue', '--pack', 'c4'])).out)
    expect((await arch3d(['catalogue', '--packs', '--no-kinds'])).out).toBe((await arch3d(['catalogue', '--packs'])).out)
  })

  it('--pack with a word that names no pack is told the folders, the word said back; beside another option of the catalogue it is refused, and so is --packs', async () => {
    const unknown = await arch3d(['catalogue', '--pack', 'Wizards'])
    expect(unknown.code).toBe(EXIT.usage)
    expect(unknown.out).toBe('')
    expect(unknown.err).toContain(`No pack that comes with the app is called "Wizards". Packs of shapes: ${PACKS.map((pack) => pack.id).join(', ')}. Icon sets: ${SETS.map((set) => set.id).join(', ')}.`)
    expect((await arch3d(['catalogue', '--pack', `c4${'x'.repeat(5000)}`])).err).toMatch(/^superglass: No pack that comes with the app is called "c4x{20,80}…"\. Packs of shapes: abstract, /)
    for (const [beside, ...value] of [['--group', 'Architecture'], ['--search', 'person'], ['--kinds'], ['--theme', 'notation'], ['--packs']]) {
      const refused = await arch3d(['catalogue', '--pack', 'c4', beside, ...value])
      expect(refused.code, beside).toBe(EXIT.usage)
      expect(refused.err, beside).toContain(`--pack prints one pack's page and --packs lists the packs: ${beside === '--packs' ? 'give one of the two' : `leave ${beside} out`}.`)
    }
    expect((await arch3d(['catalogue', '--packs', '--group', 'Architecture'])).err).toContain("--pack prints one pack's page and --packs lists the packs: leave --group out.")
  })

  it('--pack finds an installed pack by the name of its folder alone, never by the name that it gives itself, and no word of its README.md is printed', async () => {
    const dir = await folder('own-packs')
    await mkdir(path.join(dir, 'packs', 'mine'), { recursive: true })
    await writeFile(path.join(dir, 'packs', 'mine', `${TECH.packFile.written}`), JSON.stringify({ name: 'Mine alone', about: 'A sentence that only this pack says.', brings: ['shapes'] }))
    await writeFile(path.join(dir, 'packs', 'mine', 'README.md'), '# Mine alone\n\nA page that only this pack holds.\n')
    for (const written of ['Mine alone']) {
      const refused = await arch3d(['catalogue', '--pack', written, '--dir', dir], { cwd: dir })
      expect(refused.code, written).toBe(EXIT.usage)
      expect(refused.err, written).toContain(`No pack that comes with the app is called "${written}". Packs of shapes: abstract, `)
      expect(`${refused.out}${refused.err}`, written).not.toMatch(/only this pack holds/)
    }
    for (const asked of [['--packs'], ['--pack', 'mine']]) expect((await arch3d(['catalogue', ...asked, '--dir', dir], { cwd: dir })).out, asked[0]).not.toMatch(/only this pack holds/)
  })

  it('selectCatalogue and resolveGroup', () => {
    const full = catalogue()
    expect(resolveGroup(full.groups, 'ci/cd')).toBe('CI/CD')
    expect(resolveGroup(full.groups, 'Agent p')).toBe('Agent processes')
    expect(selectCatalogue(full, {}).concepts).toHaveLength(full.concepts.length)
    expect(selectCatalogue(full, { search: 'cylinder' }).kinds.map((kind) => kind.kind)).toEqual(['cylinder'])
    const both = selectCatalogue(full, { group: 'Tests', search: 'load' })
    expect(both.concepts.map((concept) => concept.id)).toEqual(['performance-tests'])
  })
})

describe('the pure parts of the commands', () => {
  it('nameFromFile', () => {
    expect(nameFromFile('./docs/software-factory.superglass.json')).toBe('Software factory')
    expect(nameFromFile('agent_flow.json')).toBe('Agent flow')
    expect(nameFromFile('.superglass.json')).toBe('Untitled diagram')
  })

  it('formatFromFile', () => {
    expect(formatFromFile('a/b/checkout.SVG')).toBe('svg')
    expect(formatFromFile('x.jpg')).toBe('jpeg')
    expect(formatFromFile('x.jpeg')).toBe('jpeg')
    expect(formatFromFile('x.superglass.json')).toBe('json')
    expect(formatFromFile('x.txt')).toBeUndefined()
    expect(formatFromFile('noextension')).toBeUndefined()
  })

  it('exportOptions: flags become the options of docs/api.md, and --option wins', () => {
    const values = { view: '2D', camera: 'Overview', width: '1920', height: '1080', 'include-inside': false, 'per-layer': true, in: 'g1', phase: 'Pilot', option: ['quality=0.9', 'width=800', 'viewport.width=1200'] }
    expect(exportOptions({ values, positionals: [] }, 'export')).toEqual({
      mode: '2d',
      view: 'Overview',
      width: 800,
      height: 1080,
      includeSubDiagrams: false,
      perLayer: true,
      diagram: 'g1',
      phase: 'Pilot',
      quality: 0.9,
      viewport: { width: 1200 },
    })
    expect(exportOptions({ values: {}, positionals: [] }, 'export')).toEqual({})
    expect(() => exportOptions({ values: { width: 'wide' }, positionals: [] }, 'export')).toThrow(/--width must be a number/)
    expect(() => exportOptions({ values: { theme: 'sepia' }, positionals: [] }, 'export')).toThrow(/--theme must be one of dark, light/)
  })

  it.each(['export', 'screenshot'])('exportOptions of %s: --option camera= is --camera, and one that differs from it is refused', (command) => {
    expect(exportOptions({ values: { option: ['camera=clearest'] }, positionals: [] }, command)).toEqual({ view: 'clearest' })
    expect(exportOptions({ values: { camera: 'top', option: ['camera=top'] }, positionals: [] }, command)).toEqual({ view: 'top' })
    expect(() => exportOptions({ values: { camera: 'front', option: ['camera=clearest'] }, positionals: [] }, command)).toThrow('--option camera=clearest is another name for --camera, and the two differ: "clearest" and "front". Send one of them.')
    expect(() => exportOptions({ values: { option: ['view=front', 'camera=clearest'] }, positionals: [] }, command)).toThrow('--option camera=clearest is another name for --option view=front, and the two differ')
  })

  it.each(['export', 'screenshot'])('exportOptions of %s: --option projection=orthographic arrives as that word', (command) => {
    expect(exportOptions({ values: { option: ['projection=orthographic'] }, positionals: [] }, command)).toMatchObject({ projection: 'orthographic' })
  })

  it('mcpConfig starts this installation', async () => {
    expect(mcpConfig('/opt/superglass')).toEqual({ mcpServers: { superglass: { command: 'node', args: ['/opt/superglass/cli/bin.js', 'mcp'] } } })
    expect(mcpConfig('/opt/superglass', '/data').mcpServers.superglass.args).toEqual(['/opt/superglass/cli/bin.js', 'mcp', '--dir', '/data'])
    const printed = (await arch3d(['mcp', '--config'])).json()
    expect(printed.mcpServers.superglass.command).toBe('node')
    expect(existsSync(printed.mcpServers.superglass.args[0])).toBe(true)
  })

  it('"mcp --config" prints JSON alone, the entry and no line beside it, and keeps a --server it is given', async () => {
    const script = (await arch3d(['mcp', '--config'])).json().mcpServers.superglass.args[0]
    expect((await arch3d(['mcp', '--config'])).out).toBe(JSON.stringify({ mcpServers: { superglass: { command: 'node', args: [script, 'mcp'] } } }, null, 2))
    const named = (await arch3d(['mcp', '--config', '--server', 'http://127.0.0.1:5861'])).json()
    expect(named.mcpServers.superglass.args).toEqual([script, 'mcp', '--server', 'http://127.0.0.1:5861'])
    expect(mcpConfig('/opt/superglass', '/data', 'http://127.0.0.1:5861').mcpServers.superglass.args).toEqual(['/opt/superglass/cli/bin.js', 'mcp', '--dir', '/data', '--server', 'http://127.0.0.1:5861'])
  })
})
