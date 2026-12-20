import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { blockOf, diagramWith, HOSTILE, marks } from './blockTestkit'

const [DOLLAR, BACKTICK, OPEN, CLOSE, SINGLE, AMPERSAND, BACKSLASH, LESS, GREATER] = [0x24, 0x60, 0x7b, 0x7d, 0x27, 0x26, 0x5c, 0x3c, 0x3e].map((point) => marks(point))

/** A file that a shell would make where it runs, and a variable of its environment: both named anew at every run, so that only this run can have made or read them. */
const MARK_FILE = `block-road-${randomUUID()}`
const PLANTED = { name: 'BLOCK_ROAD_PLANTED', value: `planted-${randomUUID()}` }

/** Texts of a diagram for the one who puts its block into a page by a script: those that try to leave the block, and those that a shell, a template or a replacement reads. */
const FOR_A_ROAD: readonly (readonly [what: string, text: string])[] = [
  ...HOSTILE,
  ['commands and variables of a shell', `${DOLLAR}(touch ${MARK_FILE}) ${BACKTICK}touch ${MARK_FILE}${BACKTICK} ${DOLLAR}${PLANTED.name} ${DOLLAR}${OPEN}${PLANTED.name}${CLOSE} ${DOLLAR}((1+1))`],
  ['expressions of a template', `${DOLLAR}${OPEN}ran()${CLOSE}${BACKTICK}${DOLLAR}${OPEN}ran()${CLOSE}`],
  ['the dollar patterns of a replacement', `${DOLLAR}${BACKTICK} ${DOLLAR}${SINGLE} ${DOLLAR}${AMPERSAND} ${DOLLAR}${DOLLAR} ${DOLLAR}1 ${DOLLAR}${LESS}a${GREATER}`],
]

describe.each(process.platform === 'win32' ? [] : ['sh', 'bash'])('a block that an unquoted here-document of %s writes into a page', (shell) => {
  it.each(FOR_A_ROAD)('with %s, stands there as it is but for a doubled backslash, which the shell reads as one: no command runs and no variable is read', (_what, text) => {
    const { block } = blockOf(diagramWith(text), { view: '3d' })
    const script = ['cat <<PAGE', '<p>Before.</p>', block, '<p>After.</p>', 'PAGE', ''].join('\n')
    const page = execFileSync(shell, ['-c', script], { cwd: tmpdir(), env: { PATH: process.env.PATH, [PLANTED.name]: PLANTED.value }, encoding: 'utf8' })
    expect(page).toBe(`<p>Before.</p>\n${block.replaceAll(`${BACKSLASH}${BACKSLASH}`, BACKSLASH)}\n<p>After.</p>\n`)
    expect(page).not.toContain(PLANTED.value)
    expect(existsSync(join(tmpdir(), MARK_FILE))).toBe(false)
  })
})

describe('a block pasted into the source of JavaScript as a template', () => {
  /** What a piece of source gives, and how often it called the function `ran` that stands in its reach. */
  const evaluated = (source: string): { value: unknown; calls: number } => {
    let calls = 0
    const value: unknown = runInNewContext(source, { ran: () => (calls += 1) })
    return { value, calls }
  }

  it.each(FOR_A_ROAD)('with %s, is the block itself under String.raw, and nothing of the diagram is evaluated', (_what, text) => {
    const { block } = blockOf(diagramWith(text), { view: '3d' })
    expect(evaluated(`String.raw${BACKTICK}${block}${BACKTICK}`)).toEqual({ value: block, calls: 0 })
  })

  it.each(FOR_A_ROAD)('with %s, evaluates nothing of the diagram without String.raw either', (_what, text) => {
    const { block } = blockOf(diagramWith(text), { view: '3d' })
    expect(evaluated(`${BACKTICK}${block}${BACKTICK}`).calls).toBe(0)
  })
})

describe('a block that replace puts into a page as its second argument', () => {
  it.each(FOR_A_ROAD)('with %s, stands at the place as it is and takes nothing of the page into itself', (_what, text) => {
    const { block } = blockOf(diagramWith(text), { view: '3d' })
    const [before, after] = [`<p title=${SINGLE}a${SINGLE}>It${SINGLE}s here:</p>`, '<p>After.</p>']
    expect(`${before}PLACE${after}`.replace('PLACE', block)).toBe(`${before}${block}${after}`)
    expect(`${before}PLACE${after}`.replace(/PL(?<a>A)CE/, block)).toBe(`${before}${block}${after}`)
  })
})
