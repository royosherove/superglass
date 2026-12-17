import { PassThrough } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { stripAnsi } from '../../server/agent/harnesses'
import { ANSWER_SOONEST_MS } from '../ask'
import { listOf } from './list'
import type { Listed } from './list'
import { answersOf, introOf, KEYS, LEFT, summaryOf, wizardChoice } from './wizard'
import type { WizardAt } from './wizard'

/**
 * The wizard of `start`, driven by keys: the reader of the keyboard is the real one, the terminal is a
 * stand-in that hands each key as a terminal that is read key by key hands it, and the clock is the row's own.
 */

const HOME = '/home/ada'
const SCRIPT = `${HOME}/superglass/cli/bin.js`
/** Claude Code with both things to set up, and Kiro CLI with its skill alone. */
const LIST: Listed = listOf(
  [
    { id: 'claude', name: 'Claude Code', skill: { is: 'missing', folder: `${HOME}/.claude/skills/superglass`, files: 12 }, tools: { is: 'unknown', program: '/usr/bin/claude' } },
    { id: 'kiro', name: 'Kiro CLI', skill: { is: 'missing', folder: `${HOME}/.kiro/skills/superglass`, files: 12 }, tools: { is: 'there' } },
  ],
  SCRIPT,
)
const [CLAUDE_SKILL, CLAUDE_TOOLS, KIRO_SKILL] = LIST.numbered
const KEY = { up: '\u001b[A', down: '\u001b[B', enter: '\r', ctrlC: '\u0003' }

interface Terminal {
  at: WizardAt
  /** What was drawn, without the codes of a terminal. */
  drawn: () => string
  /** Hands the keys one after the other, each after the wizard took the one before; the clock moves on by `ms` before each. */
  press: (keys: readonly string[], ms?: number) => Promise<void>
  raw: boolean[]
}

function terminal(env: NodeJS.ProcessEnv = { LANG: 'en_US.UTF-8' }): Terminal {
  const raw: boolean[] = []
  const input = Object.assign(new PassThrough(), { isTTY: true, setRawMode: (mode: boolean) => void raw.push(mode) }) as unknown as NodeJS.ReadStream
  const written: string[] = []
  const output = { write: (text: string) => void written.push(text) } as unknown as NodeJS.WriteStream
  let now = 0
  const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))
  return {
    at: { input, output, env, clock: () => now },
    drawn: () => stripAnsi(written.join('')),
    raw,
    press: async (keys, ms = ANSWER_SOONEST_MS) => {
      // What was typed before the first question is read away for a moment: the keys of the row come after it.
      await new Promise((resolve) => setTimeout(resolve, 120))
      for (const key of keys) {
        now += ms
        input.write(key)
        await turn()
      }
    },
  }
}

async function asked(keys: readonly string[], list = LIST, env?: NodeJS.ProcessEnv, ms?: number): Promise<{ choice: Awaited<ReturnType<typeof wizardChoice>>; drawn: string; raw: boolean[] }> {
  const at = terminal(env)
  const [choice] = await Promise.all([wizardChoice(list, at.at), at.press(keys, ms)])
  return { choice, drawn: at.drawn(), raw: at.raw }
}

describe('the wizard of start', () => {
  it('Enter at each question takes the answer that is highlighted first, the yes to everything: every thing is set up', async () => {
    const { choice, drawn } = await asked([KEY.enter, KEY.enter])
    expect(choice).toEqual({ is: 'setUp', chosen: [CLAUDE_SKILL, CLAUDE_TOOLS, KIRO_SKILL], leftOut: [] })
    // A box that says what comes, each question as one sentence with what a yes does and where, and the keys.
    for (const line of introOf(2)) expect(drawn).toContain(line)
    expect(drawn).toContain('Question 1 of 2\n  Connect Claude Code to Superglass?\n\n  A yes does 2 things:\n    - Skill: copy 12 small files that teach Claude Code to use Superglass, into this folder:\n        /home/ada/.claude/skills/superglass\n')
    expect(drawn).toContain('Question 2 of 2\n  Connect Kiro CLI to Superglass?\n\n  A yes does one thing:\n')
    expect(drawn).toContain('❯ Yes, set up both\n')
    expect(drawn).toContain(KEYS)
    expect(KEYS).toBe('Up and Down arrows move. Enter chooses. Ctrl-C leaves and changes nothing.')
  })

  it('the arrows move the highlight, round from the first answer to the last; the box at the end says what was chosen and what was skipped', async () => {
    // Down once: only the skill of Claude Code. Up once from the first answer: the last one, the no.
    const { choice, drawn } = await asked([KEY.down, KEY.enter, KEY.up, KEY.enter])
    expect(choice).toEqual({ is: 'setUp', chosen: [CLAUDE_SKILL], leftOut: [CLAUDE_TOOLS, KIRO_SKILL] })
    expect(answersOf(LIST.questions[0]).map(({ label }) => label)).toEqual(['Yes, set up both', 'Only the skill', 'Only the tools', 'No, skip Claude Code'])
    expect(answersOf(LIST.questions[1]).map(({ label }) => label)).toEqual(['Yes, set it up', 'No, skip it'])
    expect(drawn).toContain('❯ Only the skill\n')
    expect(drawn).toContain('✔ Only the skill\n')
    expect(drawn).toContain('✔ No, skip it\n')
    expect(summaryOf(LIST, new Set([CLAUDE_SKILL]))).toEqual(['Your choices', '', 'Claude Code skill         set up now', 'Claude Code tools (MCP)   skipped', 'Kiro CLI skill            skipped'])
    for (const line of summaryOf(LIST, new Set([CLAUDE_SKILL]))) expect(drawn).toContain(line)
  })

  it('a no to every question is a no to all', async () => {
    expect((await asked([KEY.up, KEY.enter, KEY.down, KEY.enter])).choice).toEqual({ is: 'no' })
  })

  it('Ctrl-C leaves at once, at the first question and at a later one: nothing is chosen, one line says so, and the terminal reads by lines again', async () => {
    for (const keys of [[KEY.ctrlC], [KEY.enter, KEY.ctrlC]]) {
      const { choice, drawn, raw } = await asked(keys)
      expect(choice).toBeNull()
      expect(drawn).toContain(LEFT)
      expect(drawn).not.toContain('Your choices')
      expect(raw.at(-1)).toBe(false)
    }
  })

  it('the end of the input leaves as Ctrl-C does', async () => {
    const at = terminal()
    const [choice] = await Promise.all([wizardChoice(LIST, at.at), new Promise((resolve) => setTimeout(resolve, 120)).then(() => at.at.input.push(null))])
    expect(choice).toBeNull()
  })

  it('an Enter that comes sooner after a question than a person reads it is nobody’s answer: the question waits on', async () => {
    const at = terminal()
    const waits = wizardChoice(LIST, at.at)
    // Two Enters at once after the first question was shown: the first is too soon; the second, later, answers it.
    await at.press([KEY.enter], 10)
    expect(at.drawn()).not.toContain('Question 2 of 2')
    await at.press([KEY.enter, KEY.enter])
    expect(await waits).toMatchObject({ is: 'setUp' })
  })

  it('where standard input cannot be read key by key, nothing is drawn and nothing is chosen', async () => {
    const written: string[] = []
    const at = { input: new PassThrough() as unknown as NodeJS.ReadStream, output: { write: (text: string) => void written.push(text) } as unknown as NodeJS.WriteStream, env: {}, clock: () => 0 }
    expect(await wizardChoice(LIST, at)).toBeNull()
    expect(written).toEqual([])
  })

  it('draws in plain signs and without colours where the terminal does not show them', async () => {
    const at = terminal({ LANG: 'C', NO_COLOR: '1' })
    await Promise.all([wizardChoice(LIST, at.at), at.press([KEY.enter, KEY.enter])])
    const text = at.drawn()
    expect(text).toContain('> Yes, set up both\n')
    expect(text).toContain('+--')
    expect(text).not.toMatch(/[╭❯✔]/)
  })
})
