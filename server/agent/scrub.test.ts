import { describe, expect, it } from 'vitest'
import { TECH } from '../../src/name.mjs'
import type { ActivityKind } from './activity'
import { carryScrubber, complaintOf, scrubbedParser, scrubWhole } from './scrub'
import { createParser } from './streams'

const MARKER = 'placeholder-marker-not-a-key-0003-abcdef'
const delta = (text: string): string => `${JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }, parent_tool_use_id: null })}\n`
const result = (text: string, failed = false): string => `${JSON.stringify({ type: 'result', subtype: 'success', is_error: failed, result: text })}\n`

/** Everything a parser says, in order. */
function heard(make: typeof scrubbedParser, keys: string[], chunks: string[], style: 'claude-stream-json' | 'text' = 'claude-stream-json'): string[] {
  const said: string[] = []
  const parser = make(style, keys, {
    text: (text) => said.push(`text ${text}`),
    activity: (line: string, kind: ActivityKind) => said.push(`activity ${kind} ${line}`),
    session: (id) => said.push(`session ${id}`),
    result: (ok, message) => said.push(`result ${ok} ${message ?? ''}`),
  })
  for (const chunk of chunks) parser.push(chunk)
  parser.end()
  return said
}

describe('a whole string, scrubbed', () => {
  it('says "(the key)" for every key in use, however often it stands there', () => {
    expect(scrubWhole(`bad key ${MARKER}, again ${MARKER}.`, [MARKER])).toBe('bad key (the key), again (the key).')
  })

  it('says "(account)" for the account\'s number inside an AWS name, with or without a key in use', () => {
    const said = 'User: arn:aws:sts::123456789012:assumed-role/app/i-0 is not authorized on arn:aws:bedrock:us-east-1:123456789012:inference-profile/x'
    expect(scrubWhole(said, [])).toBe('User: arn:aws:sts::(account):assumed-role/app/i-0 is not authorized on arn:aws:bedrock:us-east-1:(account):inference-profile/x')
  })

  it('leaves twelve figures that stand in no AWS name, and every other word, as they are', () => {
    const said = 'Order 123456789012 of arn:aws:s3:::bucket took 3 seconds.'
    expect(scrubWhole(said, [MARKER])).toBe(said)
  })

  it('looks for no key shorter than eight characters: it would be found in ordinary words', () => {
    expect(scrubWhole('the cat sat', ['cat'])).toBe('the cat sat')
  })
})

describe('the scrubber of a turn\'s streamed text', () => {
  it('finds a key that is cut across two pieces, and across three', () => {
    for (const cuts of [[20], [5, 31]]) {
      const text = `My key is ${MARKER} and that is all.`
      const at = cuts.map((cut) => 10 + cut)
      const pieces = [text.slice(0, at[0]), ...at.map((from, index) => text.slice(from, at[index + 1]))]
      const carry = carryScrubber([MARKER])
      const out = pieces.map((piece) => carry.push(piece)).join('') + carry.end()
      expect(out).toBe('My key is (the key) and that is all.')
    }
  })

  it('never lets a piece out that ends in the beginning of a key', () => {
    const carry = carryScrubber([MARKER])
    expect(carry.push(`before ${MARKER.slice(0, 12)}`)).toBe('before ')
    expect(carry.push('… not the key after all')).toBe(`${MARKER.slice(0, 12)}… not the key after all`)
    expect(carry.end()).toBe('')
  })

  it('holds nothing back with no key in use: every piece comes out as it went in', () => {
    const carry = carryScrubber([])
    for (const piece of ['one ', 'two', '', ' three']) expect(carry.push(piece)).toBe(piece)
    expect(carry.end()).toBe('')
  })
})

describe('a parser whose words reach the sink scrubbed', () => {
  const chunks = [delta('Hello '), delta('from the '), delta('fake agent.'), result('')]

  it('says with no key in use exactly what the parser says, call for call', () => {
    const plain: typeof scrubbedParser = (style, _keys, sink) => ({ ...createParser(style, sink), letOut: () => undefined })
    expect(heard(scrubbedParser, [], chunks)).toEqual(heard(plain, [], chunks))
    // A whole turn as Claude Code writes one: the session, a tool call and its result, text in pieces cut anywhere, a failure.
    const line = (event: unknown): string => `${JSON.stringify(event)}\n`
    const turn = [
      line({ type: 'system', subtype: 'init', session_id: 's-1', mcp_servers: [{ name: TECH.mcpKey.written, status: 'connected' }] }),
      line({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__superglass__add_shapes', input: { id: 'flow', shapes: [{ concept: 'queue', label: 'Jobs' }] } }] } }),
      line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: 'added' }] }] } }),
      delta('Added a queue ').slice(0, 40),
      delta('Added a queue ').slice(40) + delta('called Jobs.'),
      result('Credit balance is too low', true),
    ]
    const whole = heard(plain, [], turn)
    expect(whole).toHaveLength(5)
    expect(heard(scrubbedParser, [], turn)).toEqual(whole)
    expect(heard(scrubbedParser, [], ['plain ', 'text'], 'text')).toEqual(['text plain ', 'text text'])
  })

  it('lets the held back end out before the program\'s own word ends the turn', () => {
    const said = heard(scrubbedParser, [MARKER], [delta(`My key is ${MARKER.slice(0, 20)}`), delta(`${MARKER.slice(20)} and it ends in ${MARKER.slice(0, 7)}`), result('')])
    expect(said).toEqual(['text My key is ', `text (the key) and it ends in `, `text ${MARKER.slice(0, 7)}`, 'result true '])
  })

  it('lets the held back end out when the output ends with no word of the program', () => {
    expect(heard(scrubbedParser, [MARKER], [`ends in ${MARKER.slice(0, 7)}`], 'text')).toEqual(['text ends in ', `text ${MARKER.slice(0, 7)}`])
  })

  it('says "(the key)" for eight units or more of a key\'s beginning at which the output ends, with the program\'s own word or without', () => {
    for (const units of [8, 9, MARKER.length - 1]) {
      expect(heard(scrubbedParser, [MARKER], [delta(`It ends in ${MARKER.slice(0, units)}`), result('')])).toEqual(['text It ends in ', 'text (the key)', 'result true '])
      expect(heard(scrubbedParser, [MARKER], [`ends in ${MARKER.slice(0, units)}`], 'text')).toEqual(['text ends in ', 'text (the key)'])
    }
  })

  it('scrubs a failing sentence whole', () => {
    expect(heard(scrubbedParser, [MARKER], [result(`the key ${MARKER} was refused`, true)])).toEqual(['result false The agent could not finish: the key (the key) was refused'])
  })

  it('lets no beginning of a key stand where the parser cut a failing sentence short', () => {
    const [said] = heard(scrubbedParser, [MARKER], [result(`${'x'.repeat(360)} ${MARKER}`, true)])
    expect(said).toMatch(/^result false The agent could not finish: x+ …$/)
  })

  it('lets no beginning of a key stand where a line of activity was cut short', () => {
    const asked = `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__superglass__get_diagram', input: {} }] } })}\n`
    const failure = `${JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: `${'x'.repeat(190)} ${MARKER}` }] } })}\n`
    const [said] = heard(scrubbedParser, [MARKER], [asked, failure])
    expect(said).toMatch(/^activity other This did not work: .* \(x{190} …\)$/)
  })
})

describe('a key that a program prints in pieces around a line of activity', () => {
  const line = (event: unknown): string => `${JSON.stringify(event)}\n`
  const asked = line({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__superglass__get_diagram', input: {} }] } })
  const failed = line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: 'there is no such diagram' }] } })
  const ACTIVITY = 'activity other This did not work: read the diagram (there is no such diagram)'
  /** A part of the marker that nothing may say: any six units of it in a row. */
  const partSaid = (said: string[]): boolean => Array.from({ length: MARKER.length - 5 }, (_, from) => MARKER.slice(from, from + 6)).some((part) => said.join('\n').includes(part))

  it('is said as "(the key)" once, and neither half is said', () => {
    const said = heard(scrubbedParser, [MARKER], [delta(`My key is ${MARKER.slice(0, 21)}`), asked, failed, delta(`${MARKER.slice(21)} and that is all.`), result('')])
    expect(said).toEqual(['text My key is ', 'text (the key)', ACTIVITY, 'text  and that is all.', 'result true '])
    expect(partSaid(said)).toBe(false)
  })

  it('is said once where its rest comes in pieces, and with a second line of activity inside it', () => {
    const pieces = [delta(`My key is ${MARKER.slice(0, 12)}`), asked, failed, delta(MARKER.slice(12, 20)), delta(MARKER.slice(20, 31)), asked, failed, delta(`${MARKER.slice(31)}.`), result('')]
    expect(heard(scrubbedParser, [MARKER], pieces)).toEqual(['text My key is ', 'text (the key)', ACTIVITY, ACTIVITY, 'text .', 'result true '])
  })

  it('says the text after the line whole where it does not go on with the key, also where it began to', () => {
    const before = [delta(`It begins ${MARKER.slice(0, 12)}`), asked, failed]
    expect(heard(scrubbedParser, [MARKER], [...before, delta('and nothing more.'), result('')])).toEqual(['text It begins ', 'text (the key)', ACTIVITY, 'text and nothing more.', 'result true '])
    const wentOn = `${MARKER.slice(12, 17)} but not to its end.`
    expect(heard(scrubbedParser, [MARKER], [...before, delta(wentOn), result('')])).toEqual(['text It begins ', 'text (the key)', ACTIVITY, `text ${wentOn}`, 'result true '])
    expect(heard(scrubbedParser, [MARKER], [...before, delta(`Whole: ${MARKER}.`), result('')])).toEqual(['text It begins ', 'text (the key)', ACTIVITY, 'text Whole: (the key).', 'result true '])
  })

  it('shows seven units of the key at the most where its first pieces are shorter than eight, and "(the key)" for the rest', () => {
    const short = heard(scrubbedParser, [MARKER], [delta(`My key is ${MARKER.slice(0, 7)}`), asked, failed, delta(`${MARKER.slice(7)} and that is all.`), result('')])
    expect(short).toEqual(['text My key is ', `text ${MARKER.slice(0, 7)}`, ACTIVITY, 'text (the key) and that is all.', 'result true '])
    const pieces = [delta(`Key: ${MARKER.slice(0, 3)}`), asked, failed, delta(MARKER.slice(3, 6)), asked, failed, delta(MARKER.slice(6, 20)), asked, failed, delta(`${MARKER.slice(20)}.`), result('')]
    expect(heard(scrubbedParser, [MARKER], pieces)).toEqual(['text Key: ', `text ${MARKER.slice(0, 3)}`, ACTIVITY, `text ${MARKER.slice(3, 6)}`, ACTIVITY, 'text (the key)', ACTIVITY, 'text .', 'result true '])
    // The output ends inside the awaited rest: its piece is said with the key where "(the key)" was said or eight units have come, as printed otherwise.
    expect(heard(scrubbedParser, [MARKER], [delta(`Key: ${MARKER.slice(0, 12)}`), asked, failed, delta(MARKER.slice(12, 30)), result('')])).toEqual(['text Key: ', 'text (the key)', ACTIVITY, 'result true '])
    expect(heard(scrubbedParser, [MARKER], [delta(`Key: ${MARKER.slice(0, 3)}`), asked, failed, delta(MARKER.slice(3, 20)), result('')])).toEqual(['text Key: ', `text ${MARKER.slice(0, 3)}`, ACTIVITY, 'text (the key)', 'result true '])
    expect(heard(scrubbedParser, [MARKER], [delta(`Key: ${MARKER.slice(0, 3)}`), asked, failed, delta(MARKER.slice(3, 6)), result('')])).toEqual(['text Key: ', `text ${MARKER.slice(0, 3)}`, ACTIVITY, `text ${MARKER.slice(3, 6)}`, 'result true '])
  })

  it('lets a held end of fewer than eight units out as it was printed: it is found in ordinary words', () => {
    const said = heard(scrubbedParser, [MARKER], [delta(`It takes ${MARKER.slice(0, 7)}`), asked, failed, delta('s of any kind.'), result('')])
    expect(said).toEqual(['text It takes ', `text ${MARKER.slice(0, 7)}`, ACTIVITY, 'text s of any kind.', 'result true '])
  })

  it('says what a stopped turn held back: its last letters as printed, eight or more of a key as "(the key)"', () => {
    const said: string[] = []
    const stoppedAfter = (text: string): string[] => {
      said.length = 0
      const parser = scrubbedParser('claude-stream-json', [MARKER], { text: (piece) => said.push(piece), activity: () => undefined, session: () => undefined, result: () => undefined })
      parser.push(delta(text))
      parser.letOut()
      return [...said]
    }
    expect(stoppedAfter(`Two shape${MARKER.slice(0, 1)}`)).toEqual(['Two shape', MARKER.slice(0, 1)])
    expect(stoppedAfter(`My key is ${MARKER.slice(0, 30)}`)).toEqual(['My key is ', '(the key)'])
  })
})

describe('one key inside another', () => {
  const OUTER = `XX${MARKER}YY`

  it('leaves none of the longer key\'s ends, whichever is named first', () => {
    for (const keys of [[MARKER, OUTER], [OUTER, MARKER]]) {
      expect(scrubWhole(`outer ${OUTER} end, inner ${MARKER} end`, keys)).toBe('outer (the key) end, inner (the key) end')
      const carry = carryScrubber(keys)
      expect(carry.push(`outer XX${MARKER.slice(0, 9)}`) + carry.push(`${MARKER.slice(9)}YY end, then XX${MARKER}Y, the end.`) + carry.end()).toBe('outer (the key) end, then XX(the key)Y, the end.')
    }
  })
})

describe('the scrubber\'s work', () => {
  const OUTPUT = 200_000
  /** How often a unit of the output was held against a unit of the key, for each unit of the output. */
  const lookedAtAUnit = (key: string, output: string, piece: number): number => {
    const carry = carryScrubber([key])
    let said = 0
    for (let from = 0; from < output.length; from += piece) said += carry.push(output.slice(from, from + piece)).length
    said += carry.end().length
    expect(said).toBeLessThanOrEqual(output.length)
    return carry.looked() / output.length
  }
  /** Keys of one length that make a reader go back as far and as often as a key can: a letter repeated with another letter last, first and in the middle, and a pair repeated. */
  const worstKeys = (length: number): string[] => ['a'.repeat(length - 1) + 'b', 'b' + 'a'.repeat(length - 1), 'a'.repeat(length / 2) + 'b' + 'a'.repeat(length / 2 - 1), 'ab'.repeat(length / 2 - 1) + 'aa']

  it('is a few looks for a unit of output, whatever the key\'s length and however the output is cut', () => {
    for (const output of ['a'.repeat(OUTPUT), 'ab'.repeat(OUTPUT / 2)]) {
      for (const length of [100, 10_000]) {
        for (const key of worstKeys(length)) {
          expect(lookedAtAUnit(key, output, OUTPUT)).toBeLessThan(3)
          expect(lookedAtAUnit(key, output, 1)).toBeLessThan(3)
          expect(lookedAtAUnit(key, output, 4096)).toBeLessThan(3)
        }
      }
    }
  })

  it('finds a made key of 10,000 units as it finds a short one: none is left for its length', () => {
    for (const key of worstKeys(10_000)) {
      const carry = carryScrubber([key])
      // A part of the key in the middle of the output is no key: it stays as it was printed.
      const text = `${key.slice(0, 9_999)} ${key} ${key.slice(1)} end.`
      const said = [text.slice(0, 15_000), text.slice(15_000)].map((piece) => carry.push(piece)).join('') + carry.end()
      expect(said).toBe(`${key.slice(0, 9_999)} (the key) ${key.slice(1)} end.`)
    }
  })
})

describe('the complaint of a run: what its program wrote to standard error', () => {
  const kept = (keys: string[], pieces: string[]) => {
    const complaint = complaintOf(keys)
    for (const piece of pieces) complaint.push(piece)
    return complaint
  }

  it('is scrubbed before it is cut: a key that stands where the kept end begins leaves no part of itself', () => {
    const end = kept([MARKER], [`${'x'.repeat(500)}\nInvalid API key ${MARKER}${'y'.repeat(3980)}\n`]).end()
    expect(end).toBe(`d API key (the key)${'y'.repeat(3980)}\n`)
    expect(end).toHaveLength(4000)
  })

  it('finds a key cut across two pieces, and an AWS name cut across two', () => {
    expect(kept([MARKER], [`refused: ${MARKER.slice(0, 17)}`, `${MARKER.slice(17)} by arn:aws:iam::1234`, '56789012:role/Agent']).end()).toBe('refused: (the key) by arn:aws:iam::(account):role/Agent')
  })

  it('leaves no part of an account\'s number where the kept end begins inside an AWS name', () => {
    expect(kept([], [`arn:aws:iam::123456789012:role/Agent ${'y'.repeat(3990)}`]).end()).not.toMatch(/\d{3}/)
  })

  it('names the cause from all of it, also from what the cut let go', () => {
    const complaint = kept([MARKER], [`Invalid API key\n${'y'.repeat(9000)}`])
    expect(complaint.end()).toBe('y'.repeat(4000))
    expect(complaint.cause()).toBe('key-refused')
    expect(kept([], ['Segmentation fault']).cause('Not logged in')).toBe('signed-out')
  })

  it('is what the program wrote where it is short and holds no key', () => {
    expect(kept([], ['one\n', 'two\n']).end()).toBe('one\ntwo\n')
  })
})
