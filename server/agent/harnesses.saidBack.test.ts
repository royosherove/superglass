import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LONGEST_SHOWN } from '../../src/api/fields'
import { loadConfig } from './harnesses'
import { lackSaid } from './place'

/**
 * What a mistake of a config file says back of the file's own text. The file may have come with the diagrams,
 * from a stranger, and its sentence stands over the chat and in what the command line prints: so a wrong text
 * is named in sixty units at the most, on one line, with its marks written out.
 */

/** 199 units in which every stretch of eight stands once: where a sentence holds one, it holds that part of the text. */
const NUMBERED = Array.from({ length: 40 }, (_, at) => String(at).padStart(4, '0')).join('-')
/** A text with a line break, a terminal's escape and a mark that turns the direction of writing, then the numbers. */
const MARKER = `zq-marker\n\u001b[31m\u202e${NUMBERED}`
const STRETCH = 8

const recipe = (more: Record<string, unknown>): unknown => ({ harnesses: [{ id: 'mine', program: 'mine', args: ['{prompt}'], ...more }] })
const models = (more: Record<string, unknown>): unknown => recipe({ model: { options: [{ id: 'a' }], args: ['{model}'], ...more } })

/** Each mistake that names a text of the file: what is wrong, the text, and the file. */
const MISTAKES: Array<{ what: string; text: string; file: unknown }> = [
  { what: 'a field of the file that the server does not know', text: MARKER, file: { [MARKER]: 1 } },
  { what: 'a field of a recipe that the server does not know', text: MARKER, file: recipe({ [MARKER]: 1 }) },
  { what: 'a field of a list of models that the server does not know', text: MARKER, file: models({ [MARKER]: 1 }) },
  { what: 'a field of an option that the server does not know', text: MARKER, file: models({ options: [{ id: 'a', [MARKER]: 1 }] }) },
  { what: 'a field of "signedOut" that the server does not know', text: MARKER, file: recipe({ signedOut: { args: [], says: 'nobody', note: 'Sign in first.', [MARKER]: 1 } }) },
  { what: 'a limit that the server does not know', text: MARKER, file: { limits: { [MARKER]: 1 } } },
  { what: 'a program that is no bare name and no absolute path', text: `bin/${MARKER}`, file: recipe({ program: `bin/${MARKER}` }) },
  { what: 'a default that is not there', text: MARKER, file: { default: MARKER } },
  { what: 'an id of an option that is no id', text: MARKER, file: models({ options: [{ id: MARKER }] }) },
  { what: 'an id of an option whose name is too long', text: NUMBERED.slice(0, 120), file: models({ options: [{ id: NUMBERED.slice(0, 120), name: 'n'.repeat(61) }] }) },
  { what: 'an id that two options have', text: NUMBERED.slice(0, 120), file: models({ options: [{ id: NUMBERED.slice(0, 120) }, { id: NUMBERED.slice(0, 120) }] }) },
  { what: 'a harness named by "models" that is no id', text: MARKER, file: { models: { [MARKER]: [{ id: 'a' }] } } },
  { what: 'a path of "files" that leaves the working folder', text: `../${MARKER}`, file: recipe({ files: [{ path: `../${MARKER}`, text: '' }] }) },
]

let folder: string

/** The sentence a config file with this content is refused with, without the file's own name at its head. */
async function refusal(content: unknown): Promise<string> {
  const file = path.join(folder, 'agent.json')
  await writeFile(file, JSON.stringify(content))
  const { error } = await loadConfig(file)
  expect(error).toBeDefined()
  return (error ?? '').slice(file.length)
}

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'arch3d-said-back-'))
})

afterAll(async () => {
  await rm(folder, { recursive: true, force: true })
})

describe('a text of a config file that a person will read', () => {
  /** A terminal's escape, a mark that turns the direction of writing, a tab: what a name or a note of a stranger's file may hold. */
  const WRITTEN = 'Red\u001b[31m \u202eteam\tname'
  const KEPT = 'Red[31m team name'

  it('is kept on one line, without an escape and without a mark of direction: a name, an option\'s name, a note, how far it was tried', async () => {
    const file = path.join(folder, 'texts.json')
    const signedOut = { args: ['whoami'], says: 'nobody', note: `Sign in.\n${WRITTEN}` }
    await writeFile(file, JSON.stringify(recipe({ name: WRITTEN, note: `Get it.\n${WRITTEN}`, untested: `Tried.\r\n${WRITTEN}`, signedOut, model: { options: [{ id: 'a', name: WRITTEN }], args: ['{model}'] } })))
    const { error, harnesses } = await loadConfig(file)
    expect(error).toBeUndefined()
    const mine = harnesses.at(-1)
    expect([mine?.name, mine?.model?.options[0].name, mine?.note, mine?.untested, mine?.signedOut?.note]).toEqual([KEPT, KEPT, `Get it. ${KEPT}`, `Tried. ${KEPT}`, `Sign in. ${KEPT}`])
    // So the sentences that say a recipe's name say it clean: the two of a server that somebody set up for others.
    const hosted = { place: 'hosted', placeName: 'Team', add: '' } as const
    expect(lackSaid(hosted, 'not-installed', mine?.name ?? '', '')).toBe(`${KEPT} is not on this server.`)
    expect(lackSaid(hosted, 'signed-out', mine?.name ?? '', '')).toBe(`Nobody is signed in to ${KEPT} on this server.`)
  })

  it('is refused where nothing of a name is left, as an empty name is', async () => {
    expect(await refusal(recipe({ name: '\u001b\u202e' }))).toContain('"name" must be up to 60 characters.')
    expect(await refusal(models({ options: [{ id: 'a', name: '\u001b\u202e' }] }))).toContain('must be one line of up to 60 characters.')
    expect(await refusal(recipe({ untested: '\u001b' }))).toContain('"untested" must be true, false or one sentence')
  })
})

describe('a limit of a config file', () => {
  it.each(['toString', '__proto__', 'constructor'])('is taken by its own name alone: %s is a field the server does not know', async (key) => {
    const file = path.join(folder, 'limits.json')
    await writeFile(file, `{ "limits": { ${JSON.stringify(key)}: 5 } }`)
    expect((await loadConfig(file)).error).toContain(`"limits" has a field this server does not know: "${key}". The limits are `)
  })
})

describe('a mistake of a config file says back a text of the file', () => {
  it.each(MISTAKES)('$what: its beginning, sixty units at the most, on one line', async ({ text, file }) => {
    const said = await refusal(file)
    expect(said).toContain(text.slice(0, 3))
    // Every stretch of the text that reaches past its sixtieth unit is absent: counted, one by one.
    for (let from = LONGEST_SHOWN - STRETCH + 1; from + STRETCH <= text.length; from++) expect(said.includes(text.slice(from, from + STRETCH)), `units ${from} to ${from + STRETCH}`).toBe(false)
    for (const mark of ['\n', '\u001b', '\u202e']) expect(said.includes(mark)).toBe(false)
  })

  it('and never the value of a variable: not a recipe\'s, not a list\'s', async () => {
    const lists = { options: [{ id: 'a' }], env: { CHOSEN: [`{model} ${MARKER}`] } }
    for (const file of [recipe({ env: { WRONG: [MARKER] } }), recipe({ model: lists }), recipe({ effort: { ...lists, env: { CHOSEN: [`{effort} ${MARKER}`] } } })]) {
      expect(await refusal(file)).not.toContain('zq-marker')
    }
  })
})
