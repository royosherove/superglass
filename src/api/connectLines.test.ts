import { describe, expect, it } from 'vitest'
import { commandLine, connectSteps, entryForms, LINE_PLACE, mcpEntry, placesSaid, readConnectFacts } from './connect'
import { connectPrompt } from './connectPrompt'
import { ADDRESS, connectFacts, SCRIPT } from './testing/connectFacts'

/** Every word of a copied line that a server says of itself: the path, the address, the words of the entry. */

const mark = (point: number): string => String.fromCodePoint(point)
const DOLLAR = mark(0x24)
const BACKTICK = mark(0x60)
const SEMICOLON = mark(0x3b)
const SINGLE = mark(0x27)
const BACKSLASH = mark(0x5c)

const onDrive = (folder: string): string => `C:${BACKSLASH}${folder}${BACKSLASH}superglass${BACKSLASH}cli${BACKSLASH}bin.js`

describe('the path of the installation in a line, on Windows', () => {
  const ORDINARY = [
    'Program Files (x86)',
    `Users${BACKSLASH}O${SINGLE}Brien`,
    `Users${BACKSLASH}Zo${mark(0xeb)} ${mark(0x65e5)}${mark(0x672c)}`,
    'R+D [tools] {new}; a#b',
    `Users${BACKSLASH}${[0x645, 0x6cc, 0x200c, 0x62e].map(mark).join('')}`,
  ]

  it.each(ORDINARY)('keeps an ordinary folder between double quotes, as JSON writes it: %s', (folder) => {
    expect(commandLine(onDrive(folder))).toBe(`node ${JSON.stringify(onDrive(folder))}`)
  })

  /** The marks that are read in a path between double quotes on Windows, and those that look like a double quote, by their numbers. */
  const READ_BETWEEN_QUOTES = [0x25, 0x21, 0x5e, 0x22, 0x24, 0x60, 0x26, 0x7c, 0x3c, 0x3e, 0x201c, 0x201d, 0x201e, 0x201f, 0x2033, 0xff02, 0xab, 0xbb]

  it.each(READ_BETWEEN_QUOTES)('names the place of the path where it holds the mark U+%i, which is read between double quotes on Windows', (point) => {
    expect(commandLine(onDrive(`a${mark(point)}b`))).toBe(`node ${LINE_PLACE.script.word}`)
  })

  it('is a path of Windows by its beginning, whichever way its last separator points', () => {
    expect(commandLine(`C:${BACKSLASH}Users${BACKSLASH}a&calc/cli/bin.js`)).toBe(`node ${LINE_PLACE.script.word}`)
    expect(commandLine(`C:${BACKSLASH}Users${BACKSLASH}a (b)/cli/bin.js`)).toBe(`node ${JSON.stringify(`C:${BACKSLASH}Users${BACKSLASH}a (b)/cli/bin.js`)}`)
    expect(commandLine(`C:/tools/a${DOLLAR}b/cli/bin.js`)).toBe(`node ${LINE_PLACE.script.word}`)
    expect(commandLine(`/opt/a${BACKSLASH}b`)).toBe(`node ${JSON.stringify(`/opt/a${BACKSLASH}b`)}`)
  })
})

describe('the path of the installation in a line, on Unix', () => {
  it('gives an ordinary path between double quotes, as JSON writes it', () => {
    for (const script of [SCRIPT, '/opt/my tools/superglass/cli/bin.js', `/srv/caf${mark(0xe9)}/${mark(0x65e5)}${mark(0x672c)}/cli/bin.js`]) expect(commandLine(script)).toBe(`node "${script}"`)
  })

  it('names the place of a path that is not whole from its root: a word that begins with a hyphen is an option for node', () => {
    for (const script of ['--require=/opt/x/y.js', '-e', 'cli/bin.js', './cli/bin.js', '']) expect(commandLine(script), script).toBe(`node ${LINE_PLACE.script.word}`)
  })

  it('leaves no backslash and no single quote inside single quotes, where one shell reads the pair as a quote', () => {
    const script = `/opt/a${BACKSLASH}${SINGLE}${SEMICOLON} touch RAN #/cli/bin.js`
    expect(commandLine(script)).toBe(`node '/opt/a'${BACKSLASH}${BACKSLASH}${BACKSLASH}${SINGLE}'${SEMICOLON} touch RAN #/cli/bin.js'`)
  })
})

describe('a line that names a place says what belongs there', () => {
  const script = onDrive('100% done')
  const windows = connectFacts({ command: { script, built: true }, entry: mcpEntry(script, { server: ADDRESS }) })

  it('under each step whose line holds the place of the path, in one sentence before the step\'s own', () => {
    const said = placesSaid(`node ${LINE_PLACE.script.word} status`)
    expect(said).toBe(`Type ${LINE_PLACE.script.is} in the place of ${LINE_PLACE.script.word}: it holds a mark that a terminal does not take as written.`)
    for (const step of connectSteps(windows, 'claude').filter((one) => one.id !== 'api')) {
      expect(step.line, step.id).toContain(LINE_PLACE.script.word)
      expect(step.note?.startsWith(said ?? 'no sentence'), step.id).toBe(true)
    }
  })

  it('and nothing under a line that names none', () => {
    expect(placesSaid(`node "${SCRIPT}" status`)).toBeUndefined()
    const command = connectSteps(connectFacts(), 'claude').find((step) => step.id === 'command')
    expect(command?.note).toBeUndefined()
  })
})

describe('the address of the server in a line', () => {
  const hostile = `${ADDRESS}${SEMICOLON} touch RAN`

  it('stands bare where it is an ordinary address', () => {
    const lines = connectSteps(connectFacts(), 'agents').map((step) => step.line)
    expect(lines[0]).toBe(`node "${SCRIPT}" skill install --target agents --server ${ADDRESS}`)
    expect(lines[2]).toBe(`node "${SCRIPT}" status --server ${ADDRESS}`)
  })

  it('stands as one quoted word in the line of the skill, of the command and of the prompt where it holds a mark that a shell reads', () => {
    const facts = connectFacts({ address: hostile })
    const [skill, , command] = connectSteps(facts, 'agents')
    expect(skill.line.endsWith(` --server '${hostile}'`)).toBe(true)
    expect(command.line.endsWith(` --server '${hostile}'`)).toBe(true)
    expect(connectPrompt(facts, null)).toContain(` --server '${hostile}'`)
    expect(connectPrompt(facts, null)).not.toContain(` --server ${hostile}`)
  })

  it('names its place on Windows where it holds a mark that is read between double quotes', () => {
    const facts = connectFacts({ address: `${ADDRESS}/%PATH%`, command: { script: onDrive('Program Files'), built: true } })
    expect(connectSteps(facts, 'agents')[2].line.endsWith(` --server ${LINE_PLACE.address.word}`)).toBe(true)
  })
})

describe('the words of the MCP entry in the line that adds it', () => {
  const claude = (entry: ReturnType<typeof mcpEntry>): string => entryForms(entry).claude

  it('stand bare where they are ordinary', () => {
    expect(claude(mcpEntry(SCRIPT, { server: ADDRESS }))).toMatch(new RegExp(` -- node "${SCRIPT}" mcp --server ${ADDRESS}$`))
  })

  it('stand each as one quoted word where they hold a mark that a shell reads', () => {
    const dir = `/srv/w ${DOLLAR}(touch RAN)`
    const server = `${ADDRESS}/${BACKTICK}touch RAN${BACKTICK}`
    expect(claude(mcpEntry(SCRIPT, { dir, server })).endsWith(` mcp --dir '${dir}' --server '${server}'`)).toBe(true)
  })

  it('name the place of a word that cannot be said, the command of the entry too', () => {
    const entry = mcpEntry(SCRIPT, { server: `${ADDRESS}${mark(10)}touch RAN` })
    expect(claude(entry).endsWith(` mcp --server ${LINE_PLACE.entry.word}`)).toBe(true)
    const [key] = Object.keys(entry.mcpServers)
    const broken = { mcpServers: { [key]: { command: `node${mark(10)}touch RAN`, args: [SCRIPT, 'mcp'] } } }
    expect(claude(broken)).toMatch(new RegExp(` -- ${LINE_PLACE.entry.word} "${SCRIPT}" mcp$`))
  })
})

describe('the words of a server that go into a line', () => {
  const answered = (over: Record<string, unknown>): unknown => readConnectFacts(JSON.parse(JSON.stringify({ ...connectFacts(), ...over })))

  it('are no facts where one of them is empty; the home alone may be', () => {
    expect(answered({ address: '' })).toBeNull()
    expect(answered({ workspace: '' })).toBeNull()
    expect(answered({ command: { script: '', built: true } })).toBeNull()
    expect(answered({ skill: { folder: '' } })).toBeNull()
    expect(answered({ home: '' })).not.toBeNull()
  })

  it('are no facts where the command or a word of the entry is no clean text', () => {
    const entry = mcpEntry(SCRIPT, { server: ADDRESS })
    const [key] = Object.keys(entry.mcpServers)
    for (const word of [`a${mark(10)}b`, `a${mark(0x1b)}[31m`, `a${mark(0x202e)}b`, '']) {
      expect(answered({ entry: { mcpServers: { [key]: { command: word, args: [SCRIPT, 'mcp'] } } } }), JSON.stringify(word)).toBeNull()
      expect(answered({ entry: { mcpServers: { [key]: { command: 'node', args: [SCRIPT, 'mcp', word] } } } }), JSON.stringify(word)).toBeNull()
    }
    expect(answered({ entry })).not.toBeNull()
  })
})
