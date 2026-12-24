import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkDocument } from '../../src/api/check'
import { parseDocument, serializeDocument } from '../../src/model/validate'
import { usualAnswers } from '../../src/patterns/answers'
import { PATTERNS } from '../../src/patterns/registry'
import { boxWithALine, savedBefore, STOOD_AFTER_A_QUARTER } from '../../src/testing/savedBefore'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/** `superglass pattern`: the patterns from the command line, straight into a workspace folder. */

let root: string
let dir: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-pattern-'))
  dir = path.join(root, 'diagrams')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

async function pattern(...args: string[]): Promise<{ code: number; out: string; err: string; json: () => any }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
  const code = await run(['pattern', ...args, '--dir', dir], io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

/** What every reference of these rows says of itself. */
const SIGNED = { superglass: 'reference', version: 1, industry: 'Testing', size: 'Small', about: 'A reference of this test.', signedBy: 'The test', signedOn: '2026-11-27' }

const kept = async (): Promise<string[]> => (await readdir(dir).catch(() => [])).filter((file) => file.endsWith('.superglass.json')).sort()

describe('superglass pattern list and show', () => {
  it('names each pattern with its sentence and its questions: the sentence asked, what may be answered, the usual answer', async () => {
    const { code, out } = await pattern('list')
    expect(code).toBe(EXIT.ok)
    expect(out).toContain('ticket-to-production: Ticket to production. A ticket is written into a change by coding agents, checked, reviewed and let into production.')
    expect(out).toContain('  work: How much work arrives in a working day?\n    work is a number from 5 to 400 in steps of 5 (tickets a day). Usually 40.')
    expect(out).toContain('  review: Who reviews a change?\n    review is one of: person (A person), agent (An agent), agent-first (An agent first, a person for the rest). Usually agent-first.')
    expect(out).toContain('  reviewers: How many people review? As many stand at the release gate.')
    expect(out).toContain('  Parts, each a block:\n    tickets: Tickets. ')
    expect(out).toContain('    checks: Checks. A pipeline builds every change and runs its checks; what fails goes back to the coding agents. Words: checks, ci, pipeline, tests, build. No question shapes it.')
    expect(out).toContain('    review: Review. A change is reviewed: by a person, by an agent, or by an agent first and a person for the risky ones. Words: review, review gate, reviewer, code review, approve a change. Questions: review, reviewers.')
    expect(out).toContain('No reference factory ships yet')
  })

  it('lists the same as rows of data, each marked with what it is and where a person finds it', async () => {
    const [row] = (await pattern('list', '--json')).json().rows
    expect(row).toMatchObject({ kind: 'pattern', where: 'Examples, the tab Patterns', id: 'ticket-to-production' })
    expect(row.questions.map((question: { id: string; usual: unknown }) => [question.id, question.usual])).toEqual(Object.entries(usualAnswers(PATTERNS[0])))
    expect(row.questions[1].choices.map((choice: { id: string }) => choice.id)).toEqual(['person', 'agent', 'agent-first'])
    expect(row.parts.find((part: { id: string }) => part.id === 'review')).toMatchObject({ words: expect.arrayContaining(['review gate']), questions: ['review', 'reviewers'] })
  })

  it('shows one pattern, and says the patterns when it is asked for one that is not there', async () => {
    expect((await pattern('show', 'ticket-to-production')).out).toMatch(/^ticket-to-production: Ticket to production\./)
    const missing = await pattern('show', 'nothing')
    expect(missing.code).toBe(EXIT.failed)
    expect(missing.err).toContain('There is no pattern “nothing”. The patterns are: ticket-to-production, mailbox-to-reply.')
  })
})

describe('superglass pattern make', () => {
  it('makes a diagram of the workspace and prints its id, one sentence, the answers as used, that nothing is left to fix, the verdict and the figures it stands on', async () => {
    const { code, out } = await pattern('make', 'ticket-to-production', '--answer', 'work=40', '--answer', 'review=agent-first', '--answer', 'reviewers=2', '--answer', 'release=gate')
    expect(code).toBe(EXIT.ok)
    const lines = out.split('\n')
    expect(lines[0]).toBe(`Created "ticket-to-production" in ${dir}`)
    expect(lines[1]).toBe('Made “Ticket to production”: 40 tickets a day, an agent reviews first and a person the risky ones, 2 people to review and approve, a person lets a change into production.')
    expect(lines[2]).toBe('Answers: work=40, review=agent-first, reviewers=2, release=gate.')
    expect(lines[3]).toBe('Nothing to fix.')
    expect(lines[4]).toMatch(/^(Keeps up|All )/)
    expect(lines[5]).toMatch(/^It stands on what the people in it typically do: [^.]*\.$/)
    // What was kept opens with no repair, and the document's check finds nothing in it.
    const saved = parseDocument(await readFile(path.join(dir, 'ticket-to-production.superglass.json'), 'utf8'))
    expect(saved.repairs).toBe(0)
    expect(checkDocument(saved.doc)).toEqual([])
  })

  it('makes the mailbox from its answers, and what was kept reads back with no warning and no property kept as written', async () => {
    const { code, out } = await pattern('make', 'mailbox-to-reply', '--answer', 'mail=400', '--answer', 'kept=half')
    expect(code).toBe(EXIT.ok)
    expect(out.split('\n').slice(0, 4)).toEqual([`Created "mailbox-to-reply" in ${dir}`, 'Made “Mailbox to reply”: 400 mails a day, the filter keeps half, each mail goes on by itself, 1 person approves.', 'Answers: mail=400, kept=half, batches=one-by-one, approvers=1.', 'Nothing to fix.'])
    const saved = parseDocument(await readFile(path.join(dir, 'mailbox-to-reply.superglass.json'), 'utf8'))
    expect([saved.repairs, saved.warnings, saved.kept]).toEqual([0, [], []])
    expect(checkDocument(saved.doc)).toEqual([])
  })

  it('fills the usual answers in, and gives the same as data', async () => {
    const made = (await pattern('make', 'ticket-to-production', '--answer', 'work=60', '--answer', 'review=person', '--id', 'sixty', '--json')).json()
    expect(made).toMatchObject({ id: 'sixty', answers: { work: 60, review: 'person', reviewers: 3, release: 'gate' }, toFix: [] })
    expect(made.verdict).toMatch(/^Falls behind at Reviewers/)
  })

  it.each([
    ['review=nobody', 'review is one of: person, agent, agent-first.'],
    ['work=0', 'work is a number from 5 to 400 in steps of 5.'],
    ['work=42', 'work is a number from 5 to 400 in steps of 5.'],
    ['colour=red', '“colour” is not a question of “Ticket to production”. It asks: work, review, reviewers, release.'],
  ])('refuses --answer %s in one sentence, exits 1 and keeps nothing', async (answer, sentence) => {
    const before = await kept()
    const { code, err } = await pattern('make', 'ticket-to-production', '--answer', answer)
    expect(code).toBe(EXIT.failed)
    expect(err).toContain(sentence)
    expect(await kept()).toEqual(before)
  })

  it('keeps nothing in a dry run and says the same words', async () => {
    const before = await kept()
    const { code, out } = await pattern('make', 'ticket-to-production', '--dry-run')
    expect(code).toBe(EXIT.ok)
    expect(out.split('\n').slice(0, 3)).toEqual(['Made “Ticket to production”: 40 tickets a day, an agent reviews first and a person the risky ones, 3 people to review and approve, a person lets a change into production.', 'Answers: work=40, review=agent-first, reviewers=3, release=gate.', 'Nothing to fix.'])
    expect(out).toContain('A dry run: nothing was kept.')
    expect(await kept()).toEqual(before)
  })

  it('refuses a shape theme that is not there and a question answered twice, each in one sentence, exits 1 and keeps nothing', async () => {
    const before = await kept()
    const theme = await pattern('make', 'ticket-to-production', '--theme', 'nonsense')
    expect([theme.code, theme.err]).toEqual([EXIT.failed, expect.stringMatching(/There is no shape theme “nonsense”\. The shape themes are: /)])
    const twice = await pattern('make', 'ticket-to-production', '--answer', 'work=40', '--answer', 'work=60')
    expect([twice.code, twice.err]).toEqual([EXIT.failed, expect.stringContaining('“work” is answered twice: give each question one answer.')])
    expect(await kept()).toEqual(before)
  })

  it('makes from a reference factory’s file, an answer beside it in place of its own, and refuses a file that is none', async () => {
    const file = path.join(root, 'ours.reference.json')
    await writeFile(file, JSON.stringify({ superglass: 'reference', version: 1, name: 'Our factory', industry: 'Testing', size: 'Small', about: 'A reference of this test.', notes: ['Ours.'], signedBy: 'The test', signedOn: '2026-11-27', pattern: 'ticket-to-production', answers: { review: 'agent' } }))
    const made = (await pattern('make', '--reference', file, '--answer', 'work=20', '--json')).json()
    expect(made).toMatchObject({ id: 'our-factory', answers: { work: 20, review: 'agent' } })
    expect(made.says).toMatch(/^From the reference factory signed by The test \(Testing, Small\)\. Made “Our factory”: /)
    await writeFile(file, '{"superglass":"reference","version":1,"name":"Ours"}')
    const refused = await pattern('make', '--reference', file)
    expect(refused.code).toBe(EXIT.failed)
    expect(refused.err).toContain('This is not a reference factory: nobody signed it ("signedBy").')
  })

  it('makes from a reference whose drawing was saved while the sides of an end turned with its shape: the end is where it stood', async () => {
    const file = path.join(root, 'before.reference.json')
    await writeFile(file, JSON.stringify({ ...SIGNED, name: 'Saved before', document: JSON.parse(savedBefore(boxWithALine(90))) }))
    expect((await pattern('make', '--reference', file, '--id', 'from-before', '--json')).json()).toMatchObject({ id: 'from-before' })
    const made = parseDocument(await readFile(path.join(dir, 'from-before.superglass.json'), 'utf8')).doc
    expect(made.edges.line.source).toEqual(STOOD_AFTER_A_QUARTER)
  })

  it('makes from a reference that holds what show --json answered: the drawing as it is', async () => {
    const turned = boxWithALine(90)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, 'turned.superglass.json'), serializeDocument(turned))
    const out: string[] = []
    const io: Io = { out: (text) => out.push(text), err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
    expect(await run(['show', 'turned', '--json', '--dir', dir], io)).toBe(EXIT.ok)
    const file = path.join(root, 'answered.reference.json')
    await writeFile(file, JSON.stringify({ ...SIGNED, name: 'Answered now', document: JSON.parse(out.join('\n')).document }))
    expect((await pattern('make', '--reference', file, '--id', 'from-answer', '--json')).json()).toMatchObject({ id: 'from-answer' })
    const made = parseDocument(await readFile(path.join(dir, 'from-answer.superglass.json'), 'utf8')).doc
    expect(made.edges.line).toEqual(turned.edges.line)
  })

  it('asks for a pattern or a reference, once, and knows its three verbs', async () => {
    expect((await pattern('make')).code).toBe(EXIT.usage)
    const other = await pattern('draw')
    expect(other.code).toBe(EXIT.usage)
    expect(other.err).toContain('use "pattern list", "pattern show" or "pattern make"')
  })
})
