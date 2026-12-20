import { describe, expect, it } from 'vitest'
import { timesAsked } from '../../fromFile/testing/asked'
import { leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { importer } from './index'
import { drawnOf } from './read'
import { architecture, bytesOf, many, thing } from './testing/text'

const sign = (code: number): string => String.fromCodePoint(code)
const walked = (text: string) => drawnOf(bytesOf(text))

/** The drawing of a text that is read, and the count of each kind that was left out of it. */
function read(statements: readonly string[]) {
  const out = walked(architecture(statements))
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  return { drawn: out.drawn, left: Object.fromEntries(leftOutOf(out.tally).map((one) => [one.kind, one.count])) }
}

/** So many lines as fill most of the largest file, each of some twenty signs. */
const LINES = Math.floor(IMPORT_LIMITS.megabyte / 24)

describe('a Mermaid architecture diagram of a stranger', () => {
  it('asks the pattern engine nothing of its own: a text of groups, services, junctions, edges, hints and lines that are not read asks no pattern', () => {
    const text = architecture([
      thing('group', 'yard', { icon: 'cloud' }),
      ...many(50, (n) => thing('service', `s${n}`, { icon: 'database', around: 'yard' })),
      thing('junction', 'fork'),
      ...many(49, (n) => `s${n}:R --> L:s${n + 1}`),
      's1{group}:B -- T:fork',
      'align row s1 s2',
      'title Harbour',
      'accTitle: A harbour',
      'style s1 fill:#fff',
      'service open(server',
    ])
    expect(timesAsked(() => walked(text))).toBe(0)
    expect(walked(text)).toMatchObject({ drawn: { shapes: { length: 52 }, zones: { length: 1 }, connectors: { length: 50 } } })
  })

  it('ends an icon, a title and a quote that never close with the line or with the text', () => {
    const { drawn, left } = read(['service a(server', 'service b[Quay north', 'service c(anchor[Crane] in a', 'service d["Ledger', 'service e'])
    expect(drawn.shapes.map(({ kind, label }) => [kind, label.split('\n')[0]])).toEqual([['box', 'a'], ['box', 'Quay north'], ['box', 'c'], ['box', 'Ledger']]) // prettier-ignore
    expect(left).toEqual({ icons: 1 })
  })

  it('keeps no zone for a group past the depth among fifty thousand groups that each stand in the one above, and no ring of two groups that name each other', () => {
    const count = 50_000
    // Short ids, so that the file stays under the largest that is read.
    const id = (n: number): string => n.toString(36)
    const { drawn, left } = read(many(count, (n) => thing('group', id(n), n > 1 ? { around: id(n - 1) } : {})))
    expect(drawn.zones).toHaveLength(IMPORT_LIMITS.zonesDeep)
    expect(left).toEqual({ groupsMerged: count - IMPORT_LIMITS.zonesDeep })
    const ring = read([thing('group', 'a', { around: 'b' }), thing('group', 'b', { around: 'a' })])
    expect(ring.drawn.zones).toEqual([{ label: 'a' }, { label: 'b', zone: 0 }])
    expect(ring.left).toEqual({ notRead: 1 })
  })

  it('counts each line of a file of hints, of services of one id and of edges that name nothing, and keeps one thing of them', () => {
    const one = thing('service', 'quay')
    expect(read([one, ...many(LINES, () => 'align row quay ledger')]).left).toEqual({ layoutHints: LINES })
    const same = read(many(LINES, () => one))
    expect(same.drawn.shapes).toHaveLength(1)
    expect(same.left).toEqual({ notRead: LINES - 1 })
    const loose = read([one, ...many(LINES, () => 'gate:R --> L:ledger')])
    expect(loose.drawn.connectors).toHaveLength(0)
    expect(loose.left).toEqual({ looseConnectors: LINES })
  })

  it('reads one line as long as the largest file once: as an id it is not read, as an icon word it is a plain box', () => {
    const long = 'x'.repeat(IMPORT_LIMITS.megabyte - 64)
    expect(read([thing('service', 'quay'), `service ${long}`]).left).toEqual({ notRead: 1 })
    const icon = read([thing('service', 'quay', { icon: long })])
    expect(icon.drawn.shapes).toEqual([{ kind: 'box', label: 'quay' }])
    expect(icon.left).toEqual({ icons: 1 })
  })

  it('takes a name that every object answers to for an id like another, and for no icon word', () => {
    const { drawn, left } = read([
      thing('group', '__proto__'),
      thing('service', 'constructor', { icon: 'toString', around: '__proto__' }),
      thing('service', 'toString', { around: 'hasOwnProperty' }),
      'constructor:R -- L:toString',
      'valueOf:R -- L:constructor',
    ])
    expect(drawn.zones).toEqual([{ label: '__proto__' }])
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'constructor', zone: 0 }, { kind: 'box', label: 'toString' }]) // prettier-ignore
    expect(drawn.connectors).toHaveLength(1)
    expect(left).toEqual({ icons: 1, notRead: 1, looseConnectors: 1 })
  })

  it('takes the header word before a blank, a tab or a line end alone, and keeps no control of a terminal in a title', async () => {
    const after = async (code: number): Promise<unknown> => {
      const out = await importer.read(bytesOf(`architecture-beta${sign(code)}\nservice quay[Quay${sign(27)}[31m]\n`), 'harbour.mmd')
      return 'refused' in out ? out.refused : Object.values(out.doc.nodes).map((node) => node.label.includes(sign(27)))
    }
    for (const code of [32, 9, 13]) expect(await after(code)).toEqual([false])
    for (const code of [59, 0x200b, 0xfeff]) expect(await after(code)).toEqual({ kind: 'notThis' })
  })
})
