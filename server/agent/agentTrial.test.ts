import { describe, expect, it } from 'vitest'
import { SETUP_CAUSES, TRIAL_KINDS } from '../../src/api/agentSetup'
import type { SetupCause } from '../../src/api/agentSetup'
import { CHAT_ID } from '../../src/api/atWork'
import { createTrials, faultLine, TRIAL_FOLDER, TRIAL_OUTPUT_BYTES, TRIAL_QUESTION, TRIAL_REST_SECONDS, TRIAL_RUNS, TRIAL_SECONDS, TRIAL_STANDING, trialKind, trialRests, trialSeconds } from './agentTrial'
import type { TrialDeps } from './agentTrial'
import { TOOLS_NOT_BUILT } from './causes'
import { DEFAULT_LIMITS, PLACES } from './harnesses'
import type { HarnessRecipe } from './harnesses'
import { nameOnDisk } from './kept'

/** The trial of an agent, as far as it starts nothing: its sentences, its bounds, the word for an end, the line of a fault, and the ends before a start. */

const asIs = (line: string): string => line
/** A character by its number: none is typed here as it is. */
const char = (code: number): string => String.fromCharCode(code)

describe('what a trial asks', () => {
  it('is one line of the app that asks for one word and holds no place of a recipe, and so are its standing instructions', () => {
    for (const sentence of [TRIAL_QUESTION, TRIAL_STANDING]) {
      expect(sentence).toMatch(/^[A-Z][^\n{}]{10,80}$/)
      for (const place of PLACES) expect(sentence).not.toContain(place)
    }
    expect(TRIAL_QUESTION).toContain('one word')
  })

  it('stands in a folder whose name no chat can bear', () => {
    expect(CHAT_ID.test(TRIAL_FOLDER)).toBe(false)
    // Every name a chat has on a disk is made of these (kept.ts): the folder's name holds one that is none of them.
    expect(nameOnDisk('Chat-1_a')).toMatch(/^[a-z0-9_+-]+$/)
    expect(TRIAL_FOLDER).not.toMatch(/^[a-z0-9_+-]+$/)
  })

  it('is bounded by the smaller of a minute and the seconds of a turn, and by far fewer bytes than a turn', () => {
    expect(TRIAL_SECONDS).toBe(60)
    expect(trialSeconds(DEFAULT_LIMITS)).toBe(60)
    expect(trialSeconds({ ...DEFAULT_LIMITS, turnSeconds: 1 })).toBe(1)
    expect(TRIAL_OUTPUT_BYTES).toBe(262_144)
    expect(DEFAULT_LIMITS.outputBytes / TRIAL_OUTPUT_BYTES).toBe(32)
  })
})

describe('the word for the end of a trial', () => {
  const ended = (well: boolean, said: boolean, cause: SetupCause, line?: string) => trialKind({ well, said, cause, line })

  it('is "answers" for a program that ended well and said a letter, with nothing beside it', () => {
    expect(ended(true, true, 'unknown', 'a line that is not said')).toEqual({ kind: 'answers' })
  })

  it('is a fault for a program that ended well and said nothing', () => {
    expect(ended(true, false, 'unknown')).toEqual({ kind: 'fault', cause: 'unknown' })
  })

  it('is "signed-out" for the words of nobody signed in, with no cause and no line', () => {
    expect(ended(false, false, 'signed-out', 'Not logged in')).toEqual({ kind: 'signed-out' })
  })

  it.each(['no-key', 'key-refused', 'no-credentials', 'not-allowed', 'no-model-access', 'needs-profile', 'denied-by-organization'] as const)('is "refused" with the cause %s, and no line', (cause) => {
    expect(ended(false, true, cause, 'a line that is not said')).toEqual({ kind: 'refused', cause })
  })

  it('is a fault for every other cause, with the line where there is one', () => {
    const others = SETUP_CAUSES.filter((cause) => !['signed-out', 'no-key', 'key-refused', 'no-credentials', 'not-allowed', 'no-model-access', 'needs-profile', 'denied-by-organization'].includes(cause))
    expect(others).toHaveLength(9)
    for (const cause of others) {
      expect(ended(false, false, cause, 'It broke.')).toEqual({ kind: 'fault', cause, line: 'It broke.' })
      expect(Object.keys(ended(false, false, cause))).toEqual(['kind', 'cause'])
    }
  })

  it('is a word of the list of six, whatever the end', () => {
    for (const well of [true, false]) for (const said of [true, false]) for (const cause of SETUP_CAUSES) expect(TRIAL_KINDS).toContain(ended(well, said, cause).kind)
  })
})

describe('the line of a fault', () => {
  it('is the first line that is not empty, alone', () => {
    expect(faultLine('\n  \nfirst words\nsecond words\n', asIs)).toBe('first words')
    expect(faultLine('', asIs)).toBeUndefined()
    expect(faultLine(' \n\t\n', asIs)).toBeUndefined()
  })

  it('is 200 characters at the most', () => {
    expect(faultLine(`${'w'.repeat(5000)}\nmore`, asIs)).toBe('w'.repeat(200))
  })

  it('holds no code of a terminal and no character that draws nothing', () => {
    const coloured = `${char(27)}[31mred${char(27)}[0m`
    const unseen = [0, 7, 8, 13, 27, 127, 155, 0x200b, 0x202e, 0xfeff].map(char).join('')
    const line = faultLine(`${coloured} and ${unseen}plain\n`, asIs)
    expect(line).toBe('red and plain')
  })

  it('holds no path that its caller takes away, and is cut after that', () => {
    const folder = '/srv/scratch-of-a-server'
    const off = (line: string): string => line.split(folder).join('the scratch folder')
    expect(faultLine(`cannot write ${folder}/agent.trial/notes.txt`, off)).toBe('cannot write the scratch folder/agent.trial/notes.txt')
    expect(faultLine(`${'w'.repeat(190)} ${folder}/x`, off)).toBe(`${'w'.repeat(190)} the scrat`)
  })

  it('is left out where the rule for a secret in a text finds one', () => {
    const firstLineOfAKey = ['-----BEGIN', 'PRIVATE', 'KEY-----'].join(' ')
    expect(faultLine(`${firstLineOfAKey}\nmore`, asIs)).toBeUndefined()
    expect(faultLine(`${['pass', 'word'].join('')} = made-up-words-0001`, asIs)).toBeUndefined()
    expect(faultLine('nothing of that kind stands here', asIs)).toBe('nothing of that kind stands here')
  })
})

describe('the line of a fault that a program wrote to mislead', () => {
  /** A made-up value in a key's place, in pieces that no scan reads as a key. */
  const made = (...pieces: string[]): string => pieces.join('')
  const filler = 'w'.repeat(170)

  it('is left out where the cut to its length would divide what the rule for a secret finds in the whole line', () => {
    // A password inside an address whose last mark stands behind the cut, and an access key that the cut ends one letter short.
    const address = `${filler} see ${made('https', '://', 'someone', ':', 'made-up-words-of-a-row-0001')}${made('@', 'host.invalid/x')}`
    const key = `${'w'.repeat(181)} ${made('AK', 'IA', 'ROWSOFATRIAL0001')} was not taken`
    for (const line of [address, key]) {
      expect(line.length).toBeGreaterThan(200)
      expect(faultLine(line, asIs)).toBeUndefined()
    }
    // The same lengths with nothing of that kind are said, cut.
    expect(faultLine(`${filler} see ${'v'.repeat(60)}`, asIs)).toHaveLength(200)
  })

  it('is left out where the rule finds a secret only once the marks that draw nothing are gone', () => {
    const split = `${made('AK', 'IA')}${char(0x200b)}${made('ROWSOFATRIAL0001')}`
    expect(faultLine(`the key ${split} was not taken`, asIs)).toBeUndefined()
  })

  it('ends at a separator of lines or of paragraphs as at a line feed', () => {
    expect(faultLine(`first words${char(0x2028)}a second line`, asIs)).toBe('first words')
    expect(faultLine(`first words${char(0x2029)}a second line`, asIs)).toBe('first words')
    expect(faultLine(`${char(0x2028)} ${char(0x2029)}\nlater words`, asIs)).toBe('later words')
  })

  it('holds no variation selector, no filler letter and no other character that a text may leave undrawn', () => {
    const undrawn = [0xfe00, 0xfe0f, 0xe0100, 0xe01ef, 0x3164, 0x115f, 0x1160, 0xffa0, 0x034f, 0x180b, 0xe0041].map((code) => String.fromCodePoint(code))
    expect(faultLine(`pl${undrawn.join('')}ain ${undrawn.join(' ')} words`, asIs)).toBe(`plain ${' '.repeat(undrawn.length - 1)} words`)
    expect(faultLine(undrawn.join(''), asIs)).toBeUndefined()
  })

  it('holds two combining marks on a letter at the most', () => {
    const marks = (count: number): string => char(0x0301).repeat(count)
    expect(faultLine(`e${marks(40)}x${marks(2)}i${marks(1)}t${marks(3)}`, asIs)).toBe(`e${marks(2)}x${marks(2)}i${marks(1)}t${marks(2)}`)
  })

  it('says the home of the user short, where it stands as a whole name of a path', () => {
    const home = '/srv/home/someone'
    expect(faultLine(`cannot read ${home}/.config/agent.json and ${home}`, asIs, home)).toBe('cannot read ~/.config/agent.json and ~')
    expect(faultLine(`cannot read ${home}-else/file and ${home}2`, asIs, home)).toBe(`cannot read ${home}-else/file and ${home}2`)
    // The paths that the caller takes away are said first: a scratch folder under the home is said as the scratch folder.
    expect(faultLine(`in ${home}/tmp/scratch/x`, (line) => line.split(`${home}/tmp/scratch`).join('the scratch folder'), home)).toBe('in the scratch folder/x')
    expect(faultLine('in /opt/x', asIs, '/')).toBe('in /opt/x')
  })

  it('is cut between two characters, never within one', () => {
    const wide = String.fromCodePoint(0x1f600)
    const line = faultLine(`${'w'.repeat(199)}${wide}${wide}`, asIs)
    expect(line).toBe(`${'w'.repeat(199)}${wide}`)
  })
})

describe('a trial before anything is started', () => {
  const RECIPE: HarnessRecipe = { id: 'made-up', name: 'Made up', program: 'made-up-program', args: ['{prompt}'], output: 'text' }
  /** What the agent service lends, made up: nothing here starts a program, and each call of a part is counted. */
  const lent = (more: Partial<TrialDeps> = {}): { deps: TrialDeps; calls: string[] } => {
    const calls: string[] = []
    // A clock that every reading moves on by a whole wait: no trial of these rows meets the wait after another, but where a row brings its own clock.
    let clock = 0
    const deps: TrialDeps = {
      now: () => (clock += TRIAL_REST_SECONDS * 1000),
      config: async () => ({ default: RECIPE.id, harnesses: [RECIPE], limits: DEFAULT_LIMITS }),
      setup: { envFor: async () => ({ env: {}, keys: [] }), noHarness: (_settings, id) => `no harness ${id}` },
      statusOf: async () => {
        calls.push('statusOf')
        return { installed: true, file: '/opt/made-up/program' }
      },
      makeFolder: async () => {
        calls.push('makeFolder')
        throw new Error('the folder could not be made')
      },
      prepare: async () => {
        throw new Error('nothing is prepared in these rows')
      },
      live: new Set(),
      grace: async () => undefined,
      ...more,
    }
    return { deps, calls }
  }
  const noAsker = (): void => undefined

  it('makes no folder for a program that is not there', async () => {
    const { deps, calls } = lent({ statusOf: async () => ({ installed: false, file: null }) })
    expect(await createTrials(deps).ask(RECIPE.id, noAsker)).toEqual({ harness: RECIPE.id, kind: 'not-installed' })
    expect(calls).toEqual([])
    expect(deps.live.size).toBe(0)
  })

  it('refuses an id that is no recipe in the sentence of a turn, before a program is looked for', async () => {
    const { deps, calls } = lent()
    expect(await createTrials(deps).ask('MADE-UP', noAsker)).toEqual({ status: 400, error: 'no harness MADE-UP', code: 'unknown-harness' })
    expect(calls).toEqual([])
  })

  it("says a throw of the server's own as a fault by the cause its words name, with no line, and takes the next trial", async () => {
    const { deps, calls } = lent()
    const trials = createTrials(deps)
    expect(await trials.ask(RECIPE.id, noAsker)).toEqual({ harness: RECIPE.id, kind: 'fault', cause: 'unknown' })
    const notBuilt = createTrials(lent({ makeFolder: async () => Promise.reject(new Error(`${TOOLS_NOT_BUILT}.`)) }).deps)
    expect(await notBuilt.ask(RECIPE.id, noAsker)).toEqual({ harness: RECIPE.id, kind: 'fault', cause: 'tools-not-built' })
    expect(await trials.ask(RECIPE.id, noAsker)).toEqual({ harness: RECIPE.id, kind: 'fault', cause: 'unknown' })
    expect(calls).toEqual(['statusOf', 'makeFolder', 'statusOf', 'makeFolder'])
  })

  it('refuses a second trial while the first still waits, and takes one when the first has ended', async () => {
    let found: (status: { installed: boolean; file: string | null }) => void = () => undefined
    let looks = 0
    const { deps } = lent({
      statusOf: () => {
        looks++
        return new Promise((resolve) => (found = resolve))
      },
    })
    const trials = createTrials(deps)
    const first = trials.ask(RECIPE.id, noAsker)
    expect(await trials.ask(RECIPE.id, noAsker)).toBe(TRIAL_RUNS)
    expect([TRIAL_RUNS.status, TRIAL_RUNS.code]).toEqual([409, 'trial-running'])
    await expect.poll(() => looks, { timeout: 5000 }).toBe(1)
    found({ installed: false, file: null })
    expect(await first).toEqual({ harness: RECIPE.id, kind: 'not-installed' })
    const next = trials.ask(RECIPE.id, noAsker)
    await expect.poll(() => looks, { timeout: 5000 }).toBe(2)
    found({ installed: false, file: null })
    expect(await next).toEqual({ harness: RECIPE.id, kind: 'not-installed' })
  })

  it('waits after a trial: the next call, for any id, is refused with the whole seconds left until the clock has moved the wait on', async () => {
    let clock = 5_000
    const { deps, calls } = lent({ now: () => clock })
    const trials = createTrials(deps)
    expect(await trials.ask(RECIPE.id, noAsker)).toMatchObject({ kind: 'fault' })
    expect(await trials.ask(RECIPE.id, noAsker)).toEqual(trialRests(TRIAL_REST_SECONDS))
    clock += 3_400
    expect(await trials.ask(RECIPE.id, noAsker)).toEqual(trialRests(TRIAL_REST_SECONDS - 3))
    clock += TRIAL_REST_SECONDS * 1000 - 3_401
    // One count for the server: an id that is no recipe waits as any other, and is looked at only after the wait.
    expect(await trials.ask('ANOTHER', noAsker)).toEqual(trialRests(1))
    expect(calls).toEqual(['statusOf', 'makeFolder'])
    clock += 1
    expect(await trials.ask(RECIPE.id, noAsker)).toMatchObject({ kind: 'fault' })
    expect(calls).toEqual(['statusOf', 'makeFolder', 'statusOf', 'makeFolder'])
    expect(await trials.ask(RECIPE.id, noAsker)).toEqual(trialRests(TRIAL_REST_SECONDS))
  })

  it('says the wait as 429 with its code, the seconds as a number and in a sentence that counts one second as one', () => {
    expect(trialRests(7)).toEqual({ status: 429, code: 'trial-resting', seconds: 7, error: expect.stringMatching(/ waits 10 seconds after a trial .* Ask again in 7 seconds\.$/) })
    expect(trialRests(1).error).toMatch(/Ask again in 1 second\.$/)
  })

  it('waits after no call that began no trial: an id that is no recipe, a program that is not there', async () => {
    const clock = 5_000
    const { deps } = lent({ now: () => clock, statusOf: async () => ({ installed: false, file: null }) })
    const trials = createTrials(deps)
    expect(await trials.ask('MADE-UP', noAsker)).toMatchObject({ status: 400 })
    expect(await trials.ask(RECIPE.id, noAsker)).toEqual({ harness: RECIPE.id, kind: 'not-installed' })
    expect(await trials.ask(RECIPE.id, noAsker)).toEqual({ harness: RECIPE.id, kind: 'not-installed' })
  })

  it('waits one whole wait at the most where the clock was set back', async () => {
    let clock = 9_000_000
    const { deps } = lent({ now: () => clock })
    const trials = createTrials(deps)
    expect(await trials.ask(RECIPE.id, noAsker)).toMatchObject({ kind: 'fault' })
    clock -= 3_600_000
    expect(await trials.ask(RECIPE.id, noAsker)).toEqual(trialRests(TRIAL_REST_SECONDS))
    clock += TRIAL_REST_SECONDS * 1000
    expect(await trials.ask(RECIPE.id, noAsker)).toMatchObject({ kind: 'fault' })
  })

  it('starts nothing for an asker that went away in the waits before the start, and takes its folder away', async () => {
    const taken: string[] = []
    const folder = { folder: '/srv/scratch/agent.trial', off: asIs, remove: async () => void taken.push('removed') }
    const prepared = Object.fromEntries(PLACES.map((place) => [place, ''])) as Record<(typeof PLACES)[number], string>
    const { deps } = lent({ makeFolder: async () => folder, prepare: async () => prepared })
    const trials = createTrials(deps)
    expect(await trials.ask(RECIPE.id, (end) => end())).toEqual({ harness: RECIPE.id, kind: 'fault', cause: 'stopped' })
    expect(deps.live.size).toBe(0)
    expect(taken).toEqual(['removed'])
  })

  it('begins none once the server closes', async () => {
    const { deps, calls } = lent()
    const trials = createTrials(deps)
    await trials.close()
    expect(await trials.ask(RECIPE.id, noAsker)).toBe('closing')
    expect(calls).toEqual(['statusOf'])
  })
})
