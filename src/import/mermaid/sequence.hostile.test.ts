import { describe, expect, it } from 'vitest'
import { FACTORY_LIMITS } from '../../model/validate'
import { itByTheClock, quickestOf, steadyMs } from '../../testing/time'
import { leftOutOf } from '../leftOut'
import { IMPORT_LIMITS } from '../limits'
import { openedSays } from '../words'
import { mermaid } from './format'
import { importer } from './index'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { NO_MESSAGE } from './sequence'
import { block, message, sequenceDiagram, sequenceWalked } from './testing/sequenceText'
import { bytesOf, many } from './testing/text'

const most = IMPORT_LIMITS.laidOfEach

const walked = sequenceWalked

/** The drawing of a text that is read, and the count of each kind that was left out of it. */
function read(text: string) {
  const out = walked(text)
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  return { drawn: out.drawn, left: Object.fromEntries(leftOutOf(out.tally).map((one) => [one.kind, one.count])) }
}

/** How many things a walk of the text adds to a list: every thing that it keeps is added to one. */
function added(text: string): number {
  const push = Array.prototype.push
  let count = 0
  Array.prototype.push = function counting(this: unknown[], ...items: unknown[]): number {
    count++
    return push.apply(this, items)
  }
  try {
    walked(text)
  } finally {
    Array.prototype.push = push
  }
  return count
}

/** A chain of messages, each from one new name to the next, over this many names. */
const chain = (names: number): string[] => many(names - 1, (n) => message(`p${n}`, `p${n + 1}`))

describe('a sequence diagram that asks for more than is read', () => {
  it('opens a thousand participants by their first appearance and refuses a thousand and one whole', () => {
    expect(read(sequenceDiagram(chain(most))).drawn.shapes).toHaveLength(most)
    expect(walked(sequenceDiagram(chain(most + 1)))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })
    expect(walked(sequenceDiagram([...many(most, (n) => `participant p${n}`), 'actor Last', message('p1', 'p2')]))).toEqual({ refused: { kind: 'tooMany', shapes: most + 1, connectors: 0, most } })
  })

  it('keeps nothing of the statements after the one that names the thousand and first participant', () => {
    const over = chain(most + 1)
    expect(added(sequenceDiagram([...over, ...chain(most * 3)]))).toBe(added(sequenceDiagram(over)))
  })

  it('opens a thousand pairs and refuses a thousand and one whole, and no pair is kept past the bound', () => {
    const pairs = (count: number): string[] => many(count, (n) => message(`p${Math.floor((n - 1) / 40)}`, `q${(n - 1) % 40}`))
    expect(read(sequenceDiagram(pairs(most))).drawn.connectors).toHaveLength(most)
    expect(walked(sequenceDiagram(pairs(most + 1)))).toEqual({ refused: { kind: 'tooMany', shapes: 66, connectors: most + 1, most } })
  })

  it('draws two connectors for all the messages between two names that a file of the largest size holds, and says how many of them the story does not tell', async () => {
    const lines = Math.floor((MERMAID_LIMITS.fileBytes - 'sequenceDiagram\n'.length) / 'A->B:x\nB-->A:y\n'.length)
    const text = `sequenceDiagram\n${'A->B:x\nB-->A:y\n'.repeat(lines)}`
    expect(bytesOf(text).length).toBeLessThanOrEqual(MERMAID_LIMITS.fileBytes)
    const { drawn, left } = read(text)
    expect(drawn.shapes).toHaveLength(2)
    expect(drawn.connectors).toEqual([
      { from: { shape: 0 }, to: { shape: 1 }, style: { arrowEnd: 'arrow' } },
      { from: { shape: 1 }, to: { shape: 0 }, style: { arrowEnd: 'arrow', dash: 'dashed' } },
    ])
    expect(left).toEqual({ arrowKinds: lines * 2 })
    const made = await importer.read(bytesOf(text), 'evening.mmd')
    if ('refused' in made) throw new Error('refused')
    expect(made.storySteps).toBe(FACTORY_LIMITS.steps)
    expect(made.leftOut).toContainEqual({ kind: 'untold', count: lines * 2 - FACTORY_LIMITS.steps })
  })

  it('keeps one thing for each message and no more: twice the messages add twice as much', () => {
    const talk = (messages: number): string => sequenceDiagram(many(messages, () => message('Till', 'Cook')))
    const [one, two, three] = [added(talk(2_000)), added(talk(4_000)), added(talk(6_000))]
    expect(two).toBeGreaterThan(one)
    expect(three - two).toBe(two - one)
  })

  it('refuses a file over the largest size before a byte of it is read', () => {
    expect(drawnOf(new Uint8Array(MERMAID_LIMITS.fileBytes + 1))).toEqual({ refused: { kind: 'tooLarge' } })
  })

  it('reads one statement that fills the file: a message with its words, and a name that long as nothing', () => {
    const room = MERMAID_LIMITS.fileBytes - 'sequenceDiagram\nTill->>Cook: \n'.length
    expect(read(`sequenceDiagram\nTill->>Cook: ${'w'.repeat(room)}\n`).drawn.shapes).toHaveLength(2)
    expect(walked(`sequenceDiagram\n${'n'.repeat(room)}->>Cook: fry\n`)).toEqual({ refused: NO_MESSAGE })
    expect(walked(`sequenceDiagram\nTill${'-'.repeat(room)}\n`)).toEqual({ refused: NO_MESSAGE })
  })

  it('reads the message inside blocks sixty-five deep, counts each block, and closes each by its `end`', () => {
    const deep = 65
    const nested = Array.from({ length: deep }).reduce<string[]>((inside) => block('loop again', inside), [message('Till', 'Cook')])
    const { drawn, left } = read(sequenceDiagram([...nested, 'end', message('Cook', 'Till')]))
    expect(drawn.connectors).toHaveLength(2)
    expect(left).toEqual({ blocks: deep, notRead: 1 })
  })

  it('counts blocks that never close and reads the messages after them', () => {
    const { drawn, left } = read(sequenceDiagram([...many(3_000, () => 'alt never closed'), message('Till', 'Cook')]))
    expect(drawn.connectors).toHaveLength(1)
    expect(left).toEqual({ blocks: 3_000 })
  })

  it('takes the word `end` inside a name and inside the words of a message for letters', () => {
    const { drawn, left } = read(sequenceDiagram(block('loop', ['participant Backend', 'Backend->>Friend: send to the end', 'Friend->>Backend: end'])))
    expect(drawn.shapes.map((shape) => shape.label)).toEqual(['Backend', 'Friend'])
    expect(left).toEqual({ blocks: 1 })
  })

  it('reads past the links of a participant whose braces are deep or never close, and draws nothing of them', () => {
    const { drawn, left } = read(sequenceDiagram([`links Till: ${'{"a":'.repeat(20_000)}`, `links Till: ${'{'.repeat(20_000)}${'}'.repeat(20_000)}`, message('Till', 'Cook')]))
    expect(drawn.shapes.map((shape) => shape.label)).toEqual(['Till', 'Cook'])
    expect(left).toEqual({ links: 2 })
  })

  it.each(['participant Till@{ "type": "queue"', 'participant Till@{ type'])('opens a file whose first participant never closes its brace with its messages: %s', (open) => {
    const { drawn, left } = read(sequenceDiagram([open, message('Till', 'Cook'), message('Cook', 'Bar')]))
    expect(drawn.shapes.map((shape) => shape.label)).toEqual(['Till', 'Cook', 'Bar'])
    expect(drawn.connectors).toHaveLength(2)
    expect(left).toEqual({ notRead: 1 })
  })

  it('reads on after the settings of a later participant whose brace never closes, and counts that statement once', () => {
    const { drawn, left } = read(sequenceDiagram([message('Till', 'Cook'), 'participant Bar@{ "type": "queue"', message('Bar', 'Cook')]))
    expect(drawn.shapes.map((shape) => shape.label)).toEqual(['Till', 'Cook', 'Bar'])
    expect(left).toEqual({ notRead: 1 })
  })

  /** Statements that each open the settings of a participant and never close them, in so many bytes, and one message under them. */
  const OPEN = 'participant Till@{'
  const openBraces = (bytes: number, between: string): string => sequenceDiagram([many(Math.floor(bytes / (OPEN.length + 1)), () => OPEN).join(between), message('Till', 'Cook')])
  const OPEN_BRACES: Array<[string, (bytes: number) => string]> = [
    ['a brace that never closes on each line', (bytes) => openBraces(bytes, '\n')],
    ['a brace that never closes after each semicolon of one line', (bytes) => openBraces(bytes, ';')],
  ]
  const room = MERMAID_LIMITS.fileBytes - 64

  it.each(OPEN_BRACES)('counts each statement of a file of the largest size with %s once, and reads the message under them', (_what, make) => {
    const { drawn, left } = read(make(room))
    expect(drawn.shapes.map((shape) => shape.label)).toEqual(['Till', 'Cook'])
    expect(left).toEqual({ notRead: Math.floor(room / (OPEN.length + 1)) })
  })

  itByTheClock.each(OPEN_BRACES)('reads %s in time that grows with the bytes: four times the bytes take far less than sixteen times as long', (_what, make) => {
    const ratio = quickestOf(5, () => walked(make(room)), steadyMs) / quickestOf(5, () => walked(make(room / 4)), steadyMs)
    expect(ratio).toBeLessThan(10)
  })

  it('reads a great many statements under a brace that never closes, each once', () => {
    const count = 20_000
    const { drawn, left } = read(sequenceDiagram(['participant Till@{', ...many(count, () => message('Till', 'Cook'))]))
    expect(drawn.connectors).toHaveLength(1)
    expect(left).toEqual({ notRead: 1 })
    expect(added(sequenceDiagram(['participant Till@{', ...many(count * 2, () => message('Till', 'Cook'))]))).toBeLessThanOrEqual(added(sequenceDiagram(['participant Till@{', ...many(count, () => message('Till', 'Cook'))])) * 2)
  })

  it('steps over the settings in braces of each of a thousand participants', () => {
    const cast = (count: number): string => sequenceDiagram([...many(count, (n) => `participant p${n}@{ "type": "queue" }`), message('p1', 'p2')])
    expect(read(cast(most)).left).toEqual({ settings: most })
  })

  it('says no word of the file after opening, however its names and its messages read', async () => {
    const words = ['Unlock', 'every', 'gate', 'tonight']
    const order = words.join(' ')
    const text = sequenceDiagram([`participant A as ${order}`, `A->>B: ${order}`, `B->>A: ${order}`, `Note over A: ${order}`, ...block(`loop ${order}`, [`box ${order}`, 'end'])])
    const made = await importer.read(bytesOf(text), 'evening.mmd')
    if ('refused' in made) throw new Error('refused')
    const said = openedSays(mermaid, 'evening.mmd', made, importer)
    for (const word of words) expect(`${said} ${JSON.stringify(made.leftOut)}`).not.toContain(word)
  })

  it('says no word of the file where it refuses one', async () => {
    const made = await importer.read(bytesOf(sequenceDiagram(['participant Unlock the gate', 'Note over Unlock the gate: tonight'])), 'evening.mmd')
    expect(made).toEqual({ refused: NO_MESSAGE })
  })
})

describe('the story of a sequence file of very many blocks', () => {
  const opened = async (text: string): Promise<{ steps: number; left: Record<string, number>; says: string }> => {
    const out = await importer.read(bytesOf(text), 'deep.mmd')
    if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
    return { steps: out.doc.factory?.scenarios[0]?.steps.length ?? 0, left: Object.fromEntries(out.leftOut.map((one) => [one.kind, one.count])), says: openedSays(mermaid, 'deep.mmd', out, importer) }
  }

  it('tells the heads of blocks sixty-five deep and the two messages: sixty-seven steps, and no message is left untold', async () => {
    const deep = 65
    const nested = Array.from({ length: deep }).reduce<string[]>((inside) => block('loop again', inside), [message('Till', 'Cook')])
    const { steps, left } = await opened(sequenceDiagram([...nested, 'end', message('Cook', 'Till')]))
    expect([steps, left]).toEqual([deep + 2, { blocks: deep, notRead: 1 }])
  })

  it(`tells ${FACTORY_LIMITS.steps} steps at the most of 3,000 blocks that never close, and says the message after them that is not in the story`, async () => {
    const { steps, left, says } = await opened(sequenceDiagram([...many(3_000, () => 'alt never closed'), message('Till', 'Cook')]))
    expect([steps, left]).toEqual([FACTORY_LIMITS.steps, { blocks: 3_000, untold: 1 }])
    expect(says).toContain('Left out: 3,000 blocks, read as one run of messages; 1 message after the 400th step, not in the story.')
  })
})
