import { describe, expect, it } from 'vitest'
import { TECH } from '../name.mjs'
import { commandLine, connectSteps, entryForms, LINE_PLACE, mcpEntry, MOST_ENTRY_WORDS, placesLaid, placesSaid, readConnectFacts, scriptWord } from './connect'
import { connectPrompt } from './connectPrompt'
import { ADDRESS, connectFacts, SCRIPT } from './testing/connectFacts'

/** Every word of a copied line that a server says of itself: the path, the address, the words of the entry. */

const mark = (point: number): string => String.fromCodePoint(point)
const DOLLAR = mark(0x24)
const BACKTICK = mark(0x60)
const SEMICOLON = mark(0x3b)
const SINGLE = mark(0x27)
const BACKSLASH = mark(0x5c)
const AMPERSAND = mark(0x26)
const PERCENT = mark(0x25)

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

/** A made-up installation in a shared folder: the two backslashes, the server, the share and its folders. */
const onShare = (...folders: string[]): string => `${BACKSLASH}${BACKSLASH}${[...folders, 'superglass', 'cli', 'bin.js'].join(BACKSLASH)}`

describe('the path of an installation in a shared folder of Windows', () => {
  // No command prompt and no PowerShell ran these rows: each takes a word between double quotes as it is written (the table of lineWord.ts).
  it('stands between double quotes as it is written, its two backslashes first', () => {
    for (const script of [onShare('fileserver', 'tools'), onShare('wsl.localhost', 'Ubuntu', 'home', 'ada'), onShare('fileserver', 'R+D (new)', 'a b')]) {
      expect(commandLine(script)).toBe(`node "${script}"`)
      expect(entryForms(mcpEntry(script, { server: ADDRESS })).claude).toContain(` -- node "${script}" mcp --server ${ADDRESS}`)
    }
  })

  it('names its place where it ends with a backslash, which would take the closing quote with it', () => {
    expect(commandLine(`${onShare('fileserver', 'tools')}${BACKSLASH}`)).toBe(`node ${LINE_PLACE.script.word}`)
  })

  it('holds a dollar sign where a backslash follows it: the shares of WSL and of a drive', () => {
    for (const script of [onShare(`wsl${DOLLAR}`, 'Ubuntu', 'home', 'ada'), onShare('fileserver', `c${DOLLAR}`, 'tools')]) expect(commandLine(script)).toBe(`node "${script}"`)
    const drive = onDrive(`tools${DOLLAR}`)
    expect(commandLine(drive)).toBe(`node ${JSON.stringify(drive)}`)
    for (const script of [onShare('fileserver', `c${DOLLAR}x`), onShare('fileserver', `${DOLLAR}(calc)`), onDrive(`a${DOLLAR}${DOLLAR}`), `C:/tools/a${DOLLAR}/cli/bin.js`]) expect(commandLine(script), script).toBe(`node ${LINE_PLACE.script.word}`)
  })
})

describe('an ordinary folder and address', () => {
  it('give the lines that they always gave, to the letter', () => {
    const unix = connectFacts()
    expect(connectSteps(unix, 'kiro').slice(0, 3).map((step) => step.line)).toEqual([
      `node "${SCRIPT}" skill install --target kiro --server ${ADDRESS}`,
      entryForms(unix.entry).json,
      `node "${SCRIPT}" status --server ${ADDRESS}`,
    ])
    expect(entryForms(unix.entry).claude).toBe(`claude mcp add ${TECH.mcpKey.written} -- node "${SCRIPT}" mcp --server ${ADDRESS}`)
    expect(connectPrompt(unix, { id: 'orders', name: 'Orders' })).toContain(`\n   node "${SCRIPT}" add-shape orders --concept service --label "Drawn from outside" --server ${ADDRESS}\n`)
    const script = onDrive('Program Files (x86)')
    const windows = connectFacts({ command: { script, built: true }, entry: mcpEntry(script, { server: ADDRESS }) })
    const written = `"C:${BACKSLASH.repeat(2)}Program Files (x86)${BACKSLASH.repeat(2)}superglass${BACKSLASH.repeat(2)}cli${BACKSLASH.repeat(2)}bin.js"`
    expect(connectSteps(windows, 'claude').slice(0, 3).map((step) => step.line)).toEqual([
      `node ${written} skill install --target claude --server ${ADDRESS}`,
      `claude mcp add ${TECH.mcpKey.written} -- node ${written} mcp --server ${ADDRESS}`,
      `node ${written} status --server ${ADDRESS}`,
    ])
    for (const step of [...connectSteps(unix, 'claude'), ...connectSteps(windows, 'claude')].filter((one) => one.id !== 'tools' && one.id !== 'api')) expect(step.note === undefined || !step.note.startsWith('Type '), step.id).toBe(true)
  })
})

describe('a line that names a place says what belongs there', () => {
  const script = onDrive('100% done')
  const windows = connectFacts({ command: { script, built: true }, entry: mcpEntry(script, { server: ADDRESS }) })

  it('under each step whose line holds the place of the path, in one sentence before the step\'s own', () => {
    const typed = `Type ${LINE_PLACE.script.is} in the place of ${LINE_PLACE.script.word}`
    expect(placesSaid(['script'])).toBe(`${typed}: it holds a mark that a terminal does not take as written.`)
    for (const step of connectSteps(windows, 'claude').filter((one) => one.id !== 'api')) {
      expect(step.line, step.id).toContain(LINE_PLACE.script.word)
      expect(step.note?.startsWith(`${typed}: it holds a percent sign, which the command prompt reads as the start of a variable.`), step.id).toBe(true)
    }
  })

  it('with the mark of the folder that a terminal of Windows reads, and who reads it', () => {
    const under = (folder: string): string | undefined => connectSteps(connectFacts({ command: { script: onDrive(folder), built: true } }), 'agents')[2].note
    const typed = `Type ${LINE_PLACE.script.is} in the place of ${LINE_PLACE.script.word}`
    expect(under(`R${AMPERSAND}D`)).toBe(`${typed}: it holds an ampersand, which a terminal of Windows can read as the end of a command.`)
    expect(under(`100${PERCENT} done`)).toBe(`${typed}: it holds a percent sign, which the command prompt reads as the start of a variable.`)
    expect(under(`a${DOLLAR}b`)).toBe(`${typed}: it holds a dollar sign, which PowerShell reads as the start of a variable.`)
    expect(placesSaid(['script'], connectFacts({ command: { script: 'cli/bin.js', built: true } }))).toBe(`${typed}: it holds a mark that a terminal does not take as written.`)
  })

  it('for the places that it is handed, in their order, and nothing where it is handed none: it reads no line', () => {
    expect(placesSaid([])).toBeUndefined()
    expect(placesSaid([], connectFacts())).toBeUndefined()
    expect(placesSaid(['script', 'address'])).toBe(
      `Type ${LINE_PLACE.script.is} in the place of ${LINE_PLACE.script.word}: it holds a mark that a terminal does not take as written. Type ${LINE_PLACE.address.is} in the place of ${LINE_PLACE.address.word}: it holds a mark that a terminal does not take as written.`,
    )
    expect(Object.keys(LINE_PLACE)).toEqual(['script', 'address', 'entry'])
  })

  it('as the places that a line was laid with: a word that is the word of its own place, and no other', () => {
    expect(placesLaid({ script: LINE_PLACE.script.word, address: 'http://127.0.0.1:4317' })).toEqual(['script'])
    expect(placesLaid({ script: `"${SCRIPT}"`, address: LINE_PLACE.address.word })).toEqual(['address'])
    expect(placesLaid({ script: LINE_PLACE.address.word, address: `'${LINE_PLACE.address.word}'` })).toEqual([])
    expect(scriptWord('cli/bin.js')).toBe(LINE_PLACE.script.word)
    expect(commandLine(SCRIPT)).toBe(`node ${scriptWord(SCRIPT)}`)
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

  it('names its place on Windows where it is an address of IPv6 in brackets, and the sentence under the line says the mark; on Unix it stands in single quotes', () => {
    const facts = connectFacts({ address: 'http://[::1]:4317', command: { script: onDrive('Program Files'), built: true } })
    const command = connectSteps(facts, 'agents')[2]
    expect(command.line.endsWith(` --server ${LINE_PLACE.address.word}`)).toBe(true)
    expect(command.note).toBe(`Type ${LINE_PLACE.address.is} in the place of ${LINE_PLACE.address.word}: it holds a square bracket, which a terminal of Windows does not always hand on as written.`)
    const onUnix = connectSteps(connectFacts({ address: 'http://[::1]:4317' }), 'agents')[2]
    expect(onUnix.line).toBe(`node "${SCRIPT}" status --server 'http://[::1]:4317'`)
    expect(onUnix.note).toBeUndefined()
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

  it('are no facts where the entry has more words after its command than a line is made of', () => {
    const [key] = Object.keys(mcpEntry(SCRIPT).mcpServers)
    const entryOf = (words: number): unknown => ({ mcpServers: { [key]: { command: 'node', args: [SCRIPT, ...Array.from({ length: words - 1 }, () => 'mcp')] } } })
    expect(MOST_ENTRY_WORDS).toBe(64)
    expect(answered({ entry: entryOf(MOST_ENTRY_WORDS) })).not.toBeNull()
    expect(answered({ entry: entryOf(MOST_ENTRY_WORDS + 1) })).toBeNull()
  })
})
