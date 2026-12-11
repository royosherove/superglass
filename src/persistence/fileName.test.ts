import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportFileName } from '../export/download'
import { subDiagramsOf } from '../model/diagrams'
import { TECH } from '../name.mjs'
import { loadSample, SAMPLES } from '../samples'
import { diagramEnding, FILE_EXTENSION, fileNameFor, namedAsDiagram } from './fileName'

type FileNames = typeof import('./fileName')

/** The names of files over a made-up declaration of three words, in which the forms of `notYet` still wait. */
async function namesOf(notYet: string[]): Promise<FileNames> {
  const declared = await vi.importActual<typeof import('../name.mjs')>('../name.mjs')
  vi.resetModules()
  vi.doMock('../name.mjs', () => ({ ...declared, TECH: declared.techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet }) }))
  return import('./fileName')
}

afterEach(() => {
  vi.doUnmock('../name.mjs')
  vi.resetModules()
})

describe('fileNameFor', () => {
  it.each([
    ['Payments', 'Payments.superglass.json'],
    ['Order flow, v2', 'Order flow, v2.superglass.json'],
    ['Untitled diagram', 'Untitled diagram.superglass.json'],
    // Characters no file system takes
    ['Q3/Q4: "Payments" <v2>?', 'Q3 Q4 Payments v2.superglass.json'],
    ['a\\b|c*d', 'a b c d.superglass.json'],
    ['tabs\tand\nnewlines\r\n', 'tabs and newlines.superglass.json'],
    ['nul\u0000 and bell\u0007', 'nul and bell.superglass.json'],
    // Dots and spaces at the ends: hidden files, and names Windows cannot keep
    ['  padded  ', 'padded.superglass.json'],
    ['.hidden', 'hidden.superglass.json'],
    ['trailing dots...', 'trailing dots.superglass.json'],
    ['..', 'Untitled diagram.superglass.json'],
    // Nothing left
    ['', 'Untitled diagram.superglass.json'],
    ['   ', 'Untitled diagram.superglass.json'],
    ['///', 'Untitled diagram.superglass.json'],
    // Device names Windows reserves
    ['CON', 'CON diagram.superglass.json'],
    ['nul', 'nul diagram.superglass.json'],
    ['LPT1', 'LPT1 diagram.superglass.json'],
    ['Console', 'Console.superglass.json'],
    // A diagram named after its own file does not grow a second extension
    ['Payments.superglass.json', 'Payments.superglass.json'],
    ['Payments.json', 'Payments.superglass.json'],
    ['Payments.SUPERGLASS.JSON', 'Payments.superglass.json'],
    ['notes.json.txt', 'notes.json.txt.superglass.json'],
    // Other scripts and emoji are fine as they are
    ['ארכיטקטורת תשלומים', 'ארכיטקטורת תשלומים.superglass.json'],
    ['支付 🚀', '支付 🚀.superglass.json'],
    // An override that would make the name read backwards is not
    ['invoice\u202egnp.exe', 'invoicegnp.exe.superglass.json'],
    // Invisible characters are left out, and a name in which nothing is seen is an untitled diagram's
    [`re${String.fromCodePoint(0x200b)}view`, 'review.superglass.json'],
    [String.fromCodePoint(0x3164, 0xfe00), 'Untitled diagram.superglass.json'],
    [String.fromCodePoint(0x301), 'Untitled diagram.superglass.json'],
    // Windows reads everything before the first dot as a device's name
    ['nul.txt', 'Diagram nul.txt.superglass.json'],
    [`nul${String.fromCodePoint(0x200b)}.txt`, 'Diagram nul.txt.superglass.json'],
  ])('%j → %j', (name, expected) => {
    expect(fileNameFor(name)).toBe(expected)
  })

  it('names a saved drawing as an export of it is named, for every example and for names of invisible characters', () => {
    const made = (...points: number[]): string => String.fromCodePoint(...points)
    const tries = [made(0x3164), made(0xfe0f), made(0x301), made(0x200d), `re${made(0x202e)}view${made(0x200b)}er`, `${made(0x2699, 0xfe0f)} Settings`, made(0x1f680), '+++']
    // A device's name of Windows before a dot: with and without a character that is left out between them.
    tries.push('nul.txt', 'con.backup', 'aux .h', `nul${made(0x200b)}.txt`, `x${String.fromCharCode(0xdb40)}${made(0x200b)}${String.fromCharCode(0xdc41)}y`)
    const examples = SAMPLES.flatMap(({ id }) => {
      const doc = loadSample(id)
      if (!doc) throw new Error(`There is no example "${id}".`)
      return [doc.name, ...Object.values(subDiagramsOf(doc)).map((diagram) => diagram.name)]
    })
    for (const name of [...tries, ...examples]) expect(fileNameFor(name)).toBe(exportFileName(name, FILE_EXTENSION))
  })

  it('shortens very long names without cutting a character in half', () => {
    const name = fileNameFor('🚀'.repeat(200))
    expect(name).toBe(`${'🚀'.repeat(80)}.superglass.json`)
    expect(fileNameFor(`${'a'.repeat(79)} bcd`)).toBe(`${'a'.repeat(79)}.superglass.json`)
  })

  it('combines accents so the same name is the same file on every system', () => {
    expect(fileNameFor('Cafe\u0301')).toBe('Caf\u00e9.superglass.json')
  })

  it('never produces a name with a path or a forbidden character in it', () => {
    const awkward = ['../../etc/passwd', 'C:\\Windows\\system32', 'a/b/c', '~/.ssh/id_rsa', 'x'.repeat(5000), '\u0000', 'con.txt', 'a<b>c:d"e|f?g*h']
    for (const name of awkward) {
      const result = fileNameFor(name)
      // oxlint-disable-next-line no-control-regex -- control characters are among what must not appear
      expect(result).not.toMatch(/[<>:"/\\|?*\u0000-\u001f]/)
      expect(result).toMatch(/^[^. ].*\.superglass\.json$/)
      expect(result.length).toBeLessThanOrEqual(80 + '.superglass.json'.length)
    }
  })
})

describe('a name that says a saved diagram', () => {
  it('ends as a saved diagram’s does, whatever its capitals, or as a second copy of one is named', () => {
    for (const end of TECH.drawing.read) {
      // The two halves of the ending: the marks of a second copy stand between them.
      const [word, last] = [end.slice(0, end.lastIndexOf('.')), end.slice(end.lastIndexOf('.'))]
      const saved = [`checkout${end}`, `Checkout${end.toUpperCase()}`, `checkout${word} (1)${last}`, `checkout${word} copy 2${last}`, `checkout${word} - Copy${last}`]
      expect(saved.map(diagramEnding)).toEqual(saved.map(() => end))
      expect(saved.map(namedAsDiagram)).toEqual(saved.map(() => true))
      const others = ['package.json', `checkout${end}.txt`, end.slice(1), `checkout${word}!${last}`]
      expect(others.map(diagramEnding)).toEqual(others.map(() => undefined))
      expect(others.map(namedAsDiagram)).toEqual(others.map(() => false))
    }
  })
})

describe('the ending that a drawing’s file is given', () => {
  it('gives a drawing the ending of the file that it is known to live in, whatever that name’s capitals and also where it is a second copy’s', async () => {
    const { fileNameFor: named } = await namesOf(['drawing'])
    expect(['Old.zed.json', 'New.kit.json', 'Now.quib.json'].map((livesIn) => named('Checkout', livesIn))).toEqual(['Checkout.zed.json', 'Checkout.kit.json', 'Checkout.quib.json'])
    expect(['OLD.KIT.JSON', 'Old.kit (1).json', 'Old.zed copy 2.json'].map((livesIn) => named('Checkout', livesIn))).toEqual(['Checkout.kit.json', 'Checkout.kit.json', 'Checkout.zed.json'])
  })

  it('gives a drawing that lives in no file, or in a file whose name is no diagram’s, the ending that the declaration writes: the earlier one while the form waits, today’s once it has turned', async () => {
    for (const [notYet, written] of [
      [['drawing'], '.quib.json'],
      [[], '.kit.json'],
    ] as const) {
      const names = await namesOf([...notYet])
      expect(names.FILE_EXTENSION).toBe(written)
      const known = [undefined, null, 'backup.json', 'notes.txt', written.slice(1)]
      expect(known.map((livesIn) => names.fileNameFor('Checkout', livesIn))).toEqual(known.map(() => `Checkout${written}`))
    }
  })

  it('takes either ending off a name before it gives one: no name ends in both', async () => {
    const { fileNameFor: named } = await namesOf(['drawing'])
    // A drawing is often named after the file that it was opened from.
    const drawings = ['Checkout.kit.json', 'Checkout.quib.json', 'Checkout.ZED.Json', 'Checkout.json']
    expect(drawings.map((drawing) => named(drawing))).toEqual(drawings.map(() => 'Checkout.quib.json'))
    expect(drawings.map((drawing) => named(drawing, 'Checkout.kit.json'))).toEqual(drawings.map(() => 'Checkout.kit.json'))
  })
})

describe('the ending that a run’s file is given', () => {
  it('gives a run’s file the ending that the declaration writes: the earlier one while the form waits, today’s once it has turned', async () => {
    for (const [notYet, written] of [
      [['run'], '.quib-run.json'],
      [[], '.kit-run.json'],
    ] as const) {
      const names = await namesOf([...notYet])
      expect(names.RUN_FILE_EXTENSION).toBe(written)
      expect(names.runFileNameFor('A working day')).toBe(`A working day${written}`)
    }
  })

  it('takes every ending of a run’s file off a scenario’s name before it gives one, whatever its capitals: no name ends in both, and a drawing’s ending is no run’s', async () => {
    const { runFileNameFor: named } = await namesOf(['run'])
    // A scenario may be named after the file of a run of it.
    const scenarios = ['A working day.kit-run.json', 'A working day.quib-run.json', 'A working day.ZED-RUN.JSON', 'A working day.json']
    expect(scenarios.map((scenario) => named(scenario))).toEqual(scenarios.map(() => 'A working day.quib-run.json'))
    expect(named('Payments.kit.json')).toBe('Payments.kit.quib-run.json')
  })
})
