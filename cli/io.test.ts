import { afterEach, describe, expect, it, vi } from 'vitest'
import { atTerminal, isHome, onOneRow, processIo } from './io'
import type { Io } from './io'

const mark = (point: number): string => String.fromCodePoint(point)

/** What tells a terminal to stop wrapping a line that is wider than itself, and to wrap again. */
const [WRAP_OFF, WRAP_ON] = [`${mark(0x1b)}[?7l`, `${mark(0x1b)}[?7h`]

/** What a terminal obeys: a control, or a half of a pair that stands alone. */
// oxlint-disable-next-line no-control-regex -- control characters are exactly what is looked for
const OBEYED = /[\u0000-\u001f\u007f-\u009f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u

const LINE = '  0:07  Read package.json'

describe('a line of standard error that takes one row of a terminal', () => {
  it('stands between the wrap switched off and the wrap switched on again, with its line break', () => {
    expect(onOneRow(LINE, true)).toBe(`${WRAP_OFF}${LINE}${WRAP_ON}\n`)
  })

  it('is the line and its line break where the wrap is not switched', () => {
    expect(onOneRow(LINE, false)).toBe(`${LINE}\n`)
  })

  it('writes every code point in letters alone: no text switches the wrap or sends a control of its own', () => {
    const obeyed: string[] = []
    for (let point = 0; point <= 0x10ffff; point += 1) {
      const row = onOneRow(`a${mark(point)}b`, true)
      const whole = row.startsWith(`${WRAP_OFF}a`) && row.endsWith(`b${WRAP_ON}\n`)
      if (!whole || OBEYED.test(row.slice(WRAP_OFF.length, -WRAP_ON.length - 1))) obeyed.push(`U+${point.toString(16)}`)
    }
    expect(obeyed).toEqual([])
  })

  it('writes a switch that a text sends as its letters, and a tab or a line break as a blank', () => {
    expect(onOneRow(`Read${WRAP_ON}\ta\nb`, true)).toBe(`${WRAP_OFF}Read\\u001b[?7h a b${WRAP_ON}\n`)
    expect(onOneRow(`Read${WRAP_ON}\ta\nb`, false)).toBe('Read\\u001b[?7h a b\n')
  })
})

describe('the line that takes one row, at the streams of the process', () => {
  const stderrWas = Object.getOwnPropertyDescriptor(process.stderr, 'isTTY')

  /** Every write to standard error when the command line writes the line, at a standard error that is or is not a terminal, with `term` as TERM. */
  const writesAt = (terminal: boolean, term: string): string[] => {
    const writes: string[] = []
    vi.spyOn(process.stderr, 'write').mockImplementation((text) => {
      writes.push(String(text))
      return true
    })
    Object.defineProperty(process.stderr, 'isTTY', { value: terminal, configurable: true })
    vi.stubEnv('TERM', term)
    processIo().errOnOneRow?.(LINE)
    return writes
  }

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    if (stderrWas) Object.defineProperty(process.stderr, 'isTTY', stderrWas)
    else Reflect.deleteProperty(process.stderr, 'isTTY')
  })

  it('at a terminal is one write, with the wrap switched off before the line and on after it', () => {
    expect(writesAt(true, 'xterm-256color')).toEqual([`${WRAP_OFF}${LINE}${WRAP_ON}\n`])
  })

  it('at a terminal whose TERM is dumb is the line alone', () => {
    expect(writesAt(true, 'dumb')).toEqual([`${LINE}\n`])
  })

  it('where standard error is no terminal is the line alone', () => {
    expect(writesAt(false, 'xterm-256color')).toEqual([`${LINE}\n`])
  })

  /** Every write to standard error when the command line says that the list is over. */
  const writesAtTheEnd = (terminal: boolean, term: string): string[] => {
    const writes = writesAt(terminal, term)
    writes.length = 0
    processIo().errRowsOver?.()
    return writes
  }

  it('when the list is over, at a terminal, switches the wrap on once more and writes nothing else', () => {
    expect(writesAtTheEnd(true, 'xterm-256color')).toEqual([WRAP_ON])
  })

  it('when the list is over, writes nothing at a terminal whose TERM is dumb and nothing where standard error is no terminal', () => {
    expect(writesAtTheEnd(true, 'dumb')).toEqual([])
    expect(writesAtTheEnd(false, 'xterm-256color')).toEqual([])
  })
})

describe('the home folder', () => {
  it('is known only where it is named by a whole path: an empty text, and a path that begins in the folder a command runs in, name none', () => {
    expect(isHome('/home/ada')).toBe(true)
    expect(isHome('')).toBe(false)
    expect(isHome('ada')).toBe(false)
    expect(isHome('./ada')).toBe(false)
  })
})

describe('whether a person can be asked', () => {
  const io = (streams: Pick<Io, 'terminal' | 'inIsTerminal' | 'errIsTerminal'>): Io => ({ out: () => undefined, err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: '/', home: '/', ...streams })

  it('a person can be asked only where standard input and standard error are both a terminal', () => {
    expect(atTerminal(io({ inIsTerminal: true, errIsTerminal: true }))).toBe(true)
    expect(atTerminal(io({ inIsTerminal: true }))).toBe(false)
    expect(atTerminal(io({ errIsTerminal: true }))).toBe(false)
    expect(atTerminal(io({}))).toBe(false)
    expect(atTerminal(io({ terminal: true }))).toBe(false)
  })
})
