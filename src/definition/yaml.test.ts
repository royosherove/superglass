import { describe, expect, it } from 'vitest'
import type { Line, Pair } from './oneLine'
import { COLUMNS, writeYaml } from './yaml'

const bare = (text: string): Line => ({ kind: 'text', text, quoted: false })
const inQuotes = (text: string): Line => ({ kind: 'text', text, quoted: true })
const list = (...items: Line[]): Line => ({ kind: 'list', items })
const mapping = (...pairs: Pair[]): Line => ({ kind: 'mapping', pairs })

describe('a definition file as text', () => {
  it('writes a line for each key of the head and ends with a line break', () => {
    expect(writeYaml([['definition', bare('1')], ['factory', bare('city-bikes')], ['name', inQuotes('City bikes')]])).toBe('definition: 1\nfactory: city-bikes\nname: "City bikes"\n')
  })

  it('keeps a mapping and a list on one line where the line fits', () => {
    const text = writeYaml([['needs', mapping(['max-wait', bare('5 min')], ['evidence', list(bare('screenshot'), bare('trace'))])], ['line', list()], ['scopes', mapping()]])
    expect(text).toBe('needs: { max-wait: 5 min, evidence: [screenshot, trace] }\nline: []\nscopes: {}\n')
  })

  it('takes a line for each entry of a mapping that is wider than the columns, and of that alone', () => {
    const wide = mapping(['is', bare('durable-store')], ['needs', mapping(['retention', bare('30 d')])], ['about', inQuotes('x'.repeat(COLUMNS))])
    expect(writeYaml([['product', mapping(['uploads', wide])]])).toBe(`product:\n  uploads:\n    is: durable-store\n    needs: { retention: 30 d }\n    about: "${'x'.repeat(COLUMNS)}"\n`)
  })

  it('breaks at the first column past the widest line and not before', () => {
    const lead = 'holds: ['
    const at = (letters: number): string => writeYaml([['holds', list(bare('a'.repeat(letters)), bare('b'))]])
    const most = COLUMNS - lead.length - ', b]'.length
    expect(at(most)).toBe(`${lead}${'a'.repeat(most)}, b]\n`)
    expect(at(most + 1)).toBe(`holds:\n  - ${'a'.repeat(most + 1)}\n  - b\n`)
  })

  it('writes the first entry of a wide item of a list beside its dash', () => {
    const station = mapping(['station', bare('intake')], ['is', bare('station-intake')], ['about', inQuotes('y'.repeat(COLUMNS))])
    const text = writeYaml([['line', list(station, mapping(['gate', bare('merge')]))]])
    expect(text).toBe(`line:\n  - station: intake\n    is: station-intake\n    about: "${'y'.repeat(COLUMNS)}"\n  - { gate: merge }\n`)
  })

  it('writes a wide list inside a list with a dash for each', () => {
    const inner = list(bare('a'.repeat(60)), bare('b'.repeat(60)))
    expect(writeYaml([['rows', list(inner)]])).toBe(`rows:\n  - - ${'a'.repeat(60)}\n    - ${'b'.repeat(60)}\n`)
  })

  it('never breaks a text, however long', () => {
    const long = `${'word '.repeat(400)}end`
    expect(writeYaml([['about', inQuotes(long)]])).toBe(`about: "${long}"\n`)
  })

  it('writes a key by the rule of a text: bare where it is a plain word, else in double quotes', () => {
    const text = writeYaml([['on', bare('1')], ['010', bare('1')], ['a: b', bare('1')], ['__proto__', mapping(['# c', bare('1')])], ['line\nbreak', bare('1')]])
    expect(text).toBe('"on": 1\n"010": 1\n"a: b": 1\n"__proto__": { "# c": 1 }\n"line\\nbreak": 1\n')
  })

  it('writes nothing as a tilde', () => {
    expect(writeYaml([['egress-cost', { kind: 'nothing' }]])).toBe('egress-cost: ~\n')
  })
})
