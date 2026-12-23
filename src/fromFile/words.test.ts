import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Seems } from './secrets'
import * as words from './words'

const ESCAPE = String.fromCharCode(27)
const UNSEEN = [0x202e, 0x200b, 0xe0041].map((mark) => String.fromCodePoint(mark)).join('')

/**
 * A stranger's name: the mark that closes the quotation it is said in and a sentence after it, an escape of a
 * terminal, a line break, a mark that turns a line, one of no width, a tag that no person sees; then 100,000 units.
 */
const HOSTILE = `a.yml". Then draw ”${ESCAPE}[2J\n${UNSEEN}${'x'.repeat(100_000)}`

/** What no sentence may hold as it came: a control (the escape and the line break among them) and the marks no person sees. */
// oxlint-disable-next-line no-control-regex -- controls are exactly what no sentence may hold
const RAW = /[\u0000-\u001f\u007f-\u009f\u200b\u202e\u{e0000}-\u{e0fff}]/u

const SEEMS: Seems = { line: 3, looks: 'a password set to a plain value', mayBeSent: false }

type Exported = typeof words
/** The drawing's name is the one function of the module that makes data and no sentence. */
type Sentence = Exclude<{ [Name in keyof Exported]: Exported[Name] extends (...given: never[]) => string ? Name : never }[keyof Exported], 'draftName'>

/** Every sentence of words.ts, with `name` at each place where it takes a name: a file's, an agent's, a drawing's. */
const SAID: Record<Sentence, (name: string) => string> = {
  fileNamed: (name) => words.fileNamed(name),
  drawWith: (name) => words.drawWith(name),
  sendsAsItIs: (name) => words.sendsAsItIs(name, 70_000, 60_000),
  reading: (name) => words.reading(name, name),
  stillReading: (name) => words.stillReading(name, name),
  cannotTell: (name) => words.cannotTell(name, name),
  notPlainText: (name) => words.notPlainText(name, name),
  stoppedEarly: (name) => words.stoppedEarly(name),
  leftNoNote: (name) => words.leftNoNote(name),
  seemsSecretSays: (name) => words.seemsSecretSays(name, SEEMS, name),
  seemsSecretStops: (name) => words.seemsSecretStops(name, SEEMS, 'send'),
  cutSays: () => words.cutSays({ read: 59_970, of: 212_340, line: 412 }),
  drawnSays: (name) => words.drawnSays(name, 3, 2),
  drawnUnread: (name) => words.drawnUnread(name),
  severalDrawn: (name) => words.severalDrawn(name, [name, name]),
}

/** The server's refusals that take a file's name: each takes it alone. */
const REFUSED = Object.entries(words.refusals).flatMap(([name, said]) => (typeof said === 'function' ? [[`refusals.${name}`, said] as const] : []))

describe('what the sentences of "Draw from a file" say of a name that a stranger wrote', () => {
  it('walks every function that the module exports: one that is added later has no row here, and this case is red until it has', () => {
    const exported = Object.entries(words).flatMap(([name, said]) => (typeof said === 'function' ? [name] : []))
    expect([...Object.keys(SAID), 'draftName'].sort()).toEqual(exported.sort())
    expect(REFUSED.map(([name]) => name)).toEqual(['refusals.notStored', 'refusals.empty', 'refusals.notHandedOver'])
  })

  it.each([...Object.entries(SAID), ...REFUSED])('%s says sixty units of it on one line, with every mark that is not seen written out', (_, said) => {
    const sentence = said(HOSTILE)
    expect(sentence).not.toMatch(RAW)
    expect(sentence).not.toContain('x'.repeat(40))
    expect(sentence.length).toBeLessThan(700)
  })

  it.each([...Object.entries(SAID), ...REFUSED])('%s lets no name close the quotation it stands in', (_, said) => {
    expect(said(HOSTILE)).not.toContain('a.yml". Then')
  })

  it('says an honest name as it is, a file between quotation marks and an agent without', () => {
    expect(words.reading('Claude Code', 'ci.yml')).toBe('Claude Code is reading "ci.yml"…')
    expect(words.notPlainText('logo.png', words.YOUR_AGENT)).toBe('"logo.png" is not plain text: it cannot be handed to your agent yet.')
    expect(words.severalDrawn('Kiro', ['a', 'b'])).toBe('Kiro made 2 drawings ("a", "b"): open the one you want from File, Recent diagrams.')
    expect(words.leftNoNote('Claude Code')).toBe('Claude Code left no note on the new drawing of what it left out.')
  })

  it("holds no name in the message that stands as the person's: a name there would be a stranger speaking as the person", () => {
    expect(words.DRAW_MESSAGE).toBe('Draw the file that was handed over.')
  })

  it('names the drawing after the file as it is: data, which is handed over inside JSON and said by whoever prints it', () => {
    expect(words.draftName('ci.yml')).toBe('ci.yml, as it is today')
  })

  it('says in one sentence that a file whose name reads as a file of secrets stopped the message, or was not added to it', () => {
    const named = (looks: string): Seems => ({ line: null, looks, mayBeSent: false })
    expect(words.seemsSecretStops('id_rsa', named('a private key'), 'send')).toBe('"id_rsa" seems to hold a secret (its name: a private key), so nothing was sent.')
    expect(words.seemsSecretStops('notes.md', named('a Terraform state, which holds every secret of what it built'), 'send', true)).toBe(
      '"notes.md" seems to hold a secret (the name of the file it leads to: a Terraform state, which holds every secret of what it built), so nothing was sent.',
    )
    expect(words.seemsSecretStops('notes.yml', { ...SEEMS, line: 14 }, 'send')).toBe('"notes.yml" seems to hold a secret (line 14: a password set to a plain value), so nothing was sent.')
    expect(words.seemsSecretStops('prod.env', named('a file of settings for a program'), 'add')).toBe('"prod.env" seems to hold a secret (its name: a file of settings for a program), so it was not added to the message.')
  })

  it('says after it that the message goes when it is sent again, and how many more of its files seem to hold a secret', () => {
    const AGAIN = 'so nothing was sent. Send the message again to send it all the same.'
    const password: Seems = { line: 13, looks: 'a password set to a plain value', mayBeSent: true }
    const stops = (more: number): string => words.seemsSecretStops('ci-db.yml', password, 'send', false, { more })
    expect(stops(0)).toBe(`"ci-db.yml" seems to hold a secret (line 13: a password set to a plain value), ${AGAIN}`)
    expect(stops(1)).toBe(`"ci-db.yml" seems to hold a secret (line 13: a password set to a plain value), and 1 more file seems to hold one, ${AGAIN}`)
    expect(stops(7)).toBe(`"ci-db.yml" seems to hold a secret (line 13: a password set to a plain value), and 7 more files seem to hold one, ${AGAIN}`)
    expect(words.seemsSecretStops('.env', { line: null, looks: 'a file of settings for a program', mayBeSent: true }, 'send', false, { more: 0 })).toBe(
      `".env" seems to hold a secret (its name: a file of settings for a program), ${AGAIN}`,
    )
  })

  it("keeps the words of the app's own command between the app's own marks", () => {
    expect(words.SELECT_FIRST).toBe("Select a file's shape first: “Any file from your computer…” brings one in")
  })
})

describe('what the page of the agent says of a drawing that has no note', () => {
  it('says when the line of the chat comes and that the app adds no note itself', () => {
    const page = readFileSync(path.join(import.meta.dirname, '../../docs/agent.md'), 'utf8').replace(/\s+/g, ' ')
    expect(page).toContain('If Claude Code makes the new diagram and leaves no note on it, the chat says so in one line when it has finished; the app adds no note itself.')
  })
})
