import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { draftName } from '../src/fromFile/words'
import { addToItWith, factoryOfIt } from './commands/diagrams'
import { serveItWith } from './many'
import { newFromOps } from './commands/drawFrom'
import { runItWith } from './commands/factory'
import { serveBesideWith } from './commands/running'
import { openItWith } from './commands/view'
import { commandName } from './host/installed'
import { LONGEST_PATH } from './pathSaid'
import { toCopy } from './toCopy'

/**
 * A line that the command line prints for a person to paste into a shell holds a text that someone else wrote
 * only where a shell hands that text on to the letter. The rule is a list of what is let through, and a real
 * shell holds the list here: every printable character of ASCII, between two letters and as the first of a
 * name.
 */

const PLACE = '<its name>'

const letThrough = (text: string): boolean => toCopy(text, PLACE) !== PLACE

/** Every printable character of ASCII, from the blank to the tilde. */
const ASCII = Array.from({ length: 0x7e - 0x20 + 1 }, (_, at) => String.fromCharCode(0x20 + at))

/** The marks of ASCII that a line to copy lets through, beside its letters, its digits and the blank. */
const MARKS = "#'()*+,-./:;=?@[]_{}~"

const isLetterOrDigit = (one: string): boolean => (one >= '0' && one <= '9') || (one >= 'A' && one <= 'Z') || (one >= 'a' && one <= 'z')

/** The command of a sentence as a person pastes it: what stands after the words that lead to it, up to the words that follow. */
function pasted(sentence: string, after: string, before?: string): string {
  const from = sentence.indexOf(after) + after.length
  return sentence.slice(from, before === undefined ? undefined : sentence.indexOf(before, from))
}

/** Every line to copy that names a text of someone else: how the line is made of the text, and what the program is then handed. */
const LINES: ReadonlyArray<readonly [what: string, line: (text: string) => string, handed: (text: string) => string[]]> = [
  ['a scenario to run, by its name', (name) => pasted(runItWith('F.superglass.json', name), 'Run it with: '), (name) => ['run', 'F.superglass.json', name]],
  ['a scenario to run, by its diagram', (diagram) => pasted(runItWith(diagram, 'N'), 'Run it with: '), (diagram) => ['run', diagram, 'N']],
  ['a new file to add a shape to', (file) => pasted(addToItWith(file), 'for example: '), (file) => ['add-shape', file, '--concept', 'service', '--label', 'Orders']],
  ['a folder to serve', serveItWith, (folder) => ['serve', '--dir', folder, '--background']],
  ['a diagram whose factory is asked for', (diagram) => factoryOfIt(diagram), (diagram) => ['factory', diagram]],
  ['a folder to serve beside another server', (folder) => pasted(serveBesideWith(folder), 'prints: ', ' (then add'), (folder) => ['serve', '--dir', folder, '--port', '0', '--background']],
  ['a diagram to open in the app', (id) => pasted(openItWith(id), 'Open it with: '), (id) => ['open', id]],
  ['a drawing made from a file, by its name', (name) => newFromOps(draftName(name), 'x'), (name) => ['new', draftName(name), '--id', 'x', '--from-ops', '-']],
  ['a folder to work on without a server', (folder) => `${commandName()} list ${pasted(serveBesideWith(folder), 'without a server: ').slice(0, -1)}`, (folder) => ['list', '--dir', folder]],
]

/** Where a bash stands on this machine, if one does: it is started by its place, never looked for by its name. */
const BASH = ['/bin/bash', '/usr/bin/bash', '/usr/local/bin/bash', '/opt/homebrew/bin/bash'].find((place) => existsSync(place))

describe('a text in a line to copy', () => {
  it('stands between double marks where it is let through, and the place for it stands where it is not', () => {
    expect(toCopy("The reviewer's day (2)", PLACE)).toBe('"The reviewer\'s day (2)"')
    expect(toCopy('$HOME', PLACE)).toBe(PLACE)
  })

  it('is let through, of ASCII, with letters, digits, the blank and twenty-one marks, and with no other character', () => {
    expect(ASCII.filter((one) => letThrough(`a${one}b`)).join('')).toBe(ASCII.filter((one) => one === ' ' || isLetterOrDigit(one) || MARKS.includes(one)).join(''))
    // `&`, `|`, `<` and `>` among them: where the command is a file that the shell of Windows runs, that shell reads the line once more.
    for (const read of ['$', '`', '!', '\\', '"', '%', '^', '&', '|', '<', '>']) expect(letThrough(`a${read}b`), read).toBe(false)
  })

  it('is not let through where it begins with a hyphen: the command would read it as an option', () => {
    expect(ASCII.filter((one) => letThrough(`${one}ab`)).join('')).toBe(ASCII.filter((one) => one === ' ' || isLetterOrDigit(one) || (MARKS.includes(one) && one !== '-')).join(''))
    for (const option of ['-x', '--keep=x', '--help', '-']) expect(letThrough(option), option).toBe(false)
  })

  it('is let through in the letters and the digits of any script, with the marks that are written on a letter', () => {
    for (const name of ['Café déjà vu', 'Überprüfung 2', 'Ελληνικά', 'Проверка', '日本語のテスト', 'हिन्दी', 'اختبار ٣', 'e\u0301te\u0301']) expect(toCopy(name, PLACE), name).toBe(`"${name}"`)
  })

  it('is not let through where it is empty: a line that has no text to name says the place for it', () => {
    expect(toCopy('', PLACE)).toBe(PLACE)
  })

  it('takes its bound from its caller: sixty units where none is given, a path\'s own where the text is a path', () => {
    expect(toCopy('d'.repeat(61), PLACE)).toBe(PLACE)
    expect(toCopy('d'.repeat(61), PLACE, LONGEST_PATH)).toBe(`"${'d'.repeat(61)}"`)
    const longest = `/${'d'.repeat(LONGEST_PATH - 1)}`
    expect(toCopy(longest, PLACE, LONGEST_PATH)).toBe(`"${longest}"`)
    expect(toCopy(`${longest}d`, PLACE, LONGEST_PATH)).toBe(PLACE)
  })

  it('is not let through where it is long, holds a control or a mark that no person sees, or a sign that is no letter', () => {
    expect(letThrough('d'.repeat(60))).toBe(true)
    for (const name of ['d'.repeat(61), 'Pay\u009b2J', 'a\tb', 'a\nb', 'Pay\u202ements', 'a\u200bb', 'a\u00a0b', 'a“b”', 'a—b', 'a\u{1f642}b', 'a\ud800b']) expect(letThrough(name), JSON.stringify(name)).toBe(false)
  })
})

describe('each line to copy of the command line', () => {
  it('names a typed file, folder or diagram between double marks where a shell hands it on as it is, however long a path it is', () => {
    const deep = `/work/${'d'.repeat(200)}/my flows/orders.superglass.json`
    expect(runItWith(deep, 'A day')).toBe(`Run it with: ${commandName()} run "${deep}" "A day"`)
    expect(addToItWith(deep)).toBe(`Add to it with, for example: ${commandName()} add-shape "${deep}" --concept service --label Orders`)
    expect(serveItWith(deep)).toBe(`${commandName()} serve --dir "${deep}" --background`)
    expect(factoryOfIt('ticket-line')).toBe(`${commandName()} factory "ticket-line"`)
    expect(openItWith('Orders 2')).toBe(`Open it with: ${commandName()} open "Orders 2"`)
    expect(serveBesideWith(deep)).toBe(`Start this one on a free port and use the address it prints: ${commandName()} serve --dir "${deep}" --port 0 --background (then add --server <that address> to your commands), or work on the folder without a server: --dir "${deep}".`)
  })

  it('leaves the place for it where a shell or the command would read it as something else, where it is empty and where it is longer than a path', () => {
    for (const read of ['$(x)', 'a`x`b', 'C:\\work', '-rf', 'a"b', '100%', 'a\u202eb', 'a\nb', '', `/${'d'.repeat(LONGEST_PATH)}`]) {
      const what = JSON.stringify(read.slice(0, 20))
      expect(runItWith(read, 'A day'), what).toBe(`Run it with: ${commandName()} run <the diagram> "A day"`)
      expect(addToItWith(read), what).toBe(`Add to it with, for example: ${commandName()} add-shape <the file> --concept service --label Orders`)
      expect(serveItWith(read), what).toBe(`${commandName()} serve --dir <the folder> --background`)
      expect(factoryOfIt(read), what).toBe(`${commandName()} factory <the diagram>`)
      expect(openItWith(read), what).toBe(`Open it with: ${commandName()} open <the diagram>`)
      expect(serveBesideWith(read), what).toContain('serve --dir <the folder> --port 0 --background (then add --server <that address> to your commands), or work on the folder without a server: --dir <the folder>.')
    }
  })

  it('says a place in words that hold no mark a shell waits to see closed: no apostrophe, no double mark, no backquote', () => {
    const lines = [runItWith('$(x)', '$(x)'), addToItWith('$(x)'), serveItWith('$(x)'), factoryOfIt('$(x)'), serveBesideWith('$(x)'), openItWith('$(x)')]
    for (const line of lines) expect(line.slice(line.indexOf(commandName())), line).not.toMatch(/['"`]/)
    expect(runItWith('F.superglass.json', '$(x)')).toBe(`Run it with: ${commandName()} run "F.superglass.json" <the name of the scenario>`)
  })
})

describe.skipIf(BASH === undefined)('a text in a line to copy, pasted into a real bash (passed over where the machine has no bash)', () => {
  it.each(LINES)('comes out of the shell as one argument, to the letter, in the line of %s', async (_what, line, handed) => {
    const folder = await mkdtemp(path.join(tmpdir(), 'arch3d-to-copy-'))
    const empty = path.join(folder, 'path')
    await mkdir(empty)
    const names = ASCII.flatMap((one) => [`a${one}b`, `${one}ab`]).filter(letThrough)
    const [program, ...before] = commandName().split(' ')
    // The program that the lines name is a function here: it prints what it was handed, each argument closed by a unit separator.
    const script = [`${program}() { printf '%s\\037' "$@"; printf '\\n'; }`, ...names.map(line)]
    await writeFile(path.join(folder, 'pasted.sh'), `${script.join('\n')}\n`)
    const said = execFileSync(BASH as string, ['--noprofile', '--norc', path.join(folder, 'pasted.sh')], { cwd: folder, env: { PATH: empty }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    expect(said.split('\n').slice(0, -1)).toEqual(names.map((name) => [...before, ...handed(name), ''].join('\u001f')))
    // 84 between two letters (62 letters and digits, the blank, 21 marks) and 83 as the first of a name: the hyphen is out.
    expect(names).toHaveLength(167)
  })

  it("runs nothing of a file's name where the line that draw-from prints is pasted: a name that would make a file makes none", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'arch3d-to-copy-'))
    const empty = path.join(folder, 'path')
    await mkdir(empty)
    const [program] = commandName().split(' ')
    // A file's name as a stranger's repository may hold one. `touch` is a function of the script, and the folder is the case's own.
    const line = newFromOps(draftName('$(touch proof-touched).yml'), 'touch-proof-touched-yml')
    await writeFile(path.join(folder, 'pasted.sh'), [`${program}() { :; }`, 'touch() { : > "$1"; }', line, ''].join('\n'))
    // The place that stands for the name is no name: the shell may refuse the line. What counts is that nothing ran.
    spawnSync(BASH as string, ['--noprofile', '--norc', path.join(folder, 'pasted.sh')], { cwd: folder, env: { PATH: empty }, stdio: 'ignore' })
    expect(existsSync(path.join(folder, 'proof-touched'))).toBe(false)
    expect(line).not.toContain('$(')
  })
})
