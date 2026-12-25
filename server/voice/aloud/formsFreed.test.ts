import { describe, expect, it } from 'vitest'
import { BESIDE_WAYS, CUT_WAYS, RUN_KINDS, TOLD_KINDS, UNSEEN_WAYS, WIDE_WAYS, holdsNone, madeUpKey } from '../../../src/voice/aloud/testing/kindsByWays'
import { NAME_LINES, VALUE_LINES, smallValue } from '../../../src/voice/aloud/testing/sownTexts'
import { madePlain } from '../../../src/voice/aloud/unseenSigns'
import { LEFT_OUT } from '../../../src/voice/aloud/withoutSecrets'
import { startedStandIn } from '../testing/standInService'
import { ownLine, service } from '../testing/voiceServer'

const FIRST = 'First the builder.'
const LAST = 'Then the judge.'
const kindOf = (name: string) => [...TOLD_KINDS, ...RUN_KINDS].find((one) => one.kind === name)!
const besideWay = (name: string) => BESIDE_WAYS.find((way) => way.way === name)!

async function road() {
  const { speech, provider } = await startedStandIn()
  const url = await service({}, true, { providers: [provider] })
  const aloud = (text: string) =>
    fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url) }, body: JSON.stringify({ provider: 'stand-in', voice: 'calm', text }) })
  return { speech, aloud }
}

/** What the page was answered, its headers and its bytes as text. */
async function answered(read: Response): Promise<string> {
  return [...read.headers].flat().join(' ') + Buffer.from(await read.arrayBuffer()).toString('latin1')
}

describe('a made-up secret on its way to a speech service', () => {
  it.each([
    ['a key with a fixed head', kindOf('a live key of a payment service'), (said: string) => [FIRST, said, LAST].join('\n')],
    ['a value with a sign that draws nothing between all its letters', kindOf('a key of Google'), () => UNSEEN_WAYS[1].lay(kindOf('a key of Google')).text],
    ['a long run that is no word', kindOf('a run of 40 signs'), (said: string) => [FIRST, said, LAST].join('\n')],
    ['a value that lies over a line break', kindOf('a token sent with a request'), () => CUT_WAYS[0].lay(kindOf('a token sent with a request')).text],
    ['a value with a sign that draws nothing and a letter right before it', kindOf('an access key id'), () => besideWay('with the sign 200b and a letter before it, bare in a sentence').lay(kindOf('an access key id')).text],
    ['a value in letters of full width', kindOf('a live key of a payment service'), () => WIDE_WAYS[0].lay(kindOf('a live key of a payment service')).text],
  ] as const)('does not reach it: %s; the service gets the other lines and one sentence, and no answer says which line it was', async (_part, one, lay) => {
    const { speech, aloud } = await road()
    const read = await aloud(lay(one.said))
    expect([read.status, read.headers.get('content-type')]).toEqual([200, 'audio/wav'])
    const all = await answered(read)
    expect(holdsNone(all, one.value, madePlain)).toBe(true)
    for (const word of ['secret', 'left out', 'line 2']) expect(all).not.toContain(word)
    expect(speech.asked.map((line) => line.text)).toEqual([[FIRST, LEFT_OUT, LAST].join('\n')])
  })

  it('does not reach it: the body lines of a private key whose first line is not there', async () => {
    const { speech, aloud } = await road()
    const key = madeUpKey()
    const read = await aloud(['Here it is.', ...key.slice(1), 'Keep it.'].join('\n'))
    expect(read.status).toBe(200)
    const all = await answered(read)
    const asked = speech.asked.map((line) => line.text)
    for (const line of key.slice(1, 4)) expect([holdsNone(all, line, madePlain), holdsNone(asked.join('\n'), line, madePlain)]).toEqual([true, true])
    expect(asked).toEqual([['Here it is.', LEFT_OUT, key[4], 'Keep it.'].join('\n')])
  })

  it('does not reach it: a value on a line of its own under the name of a secret, a line with a key between the two', async () => {
    const { speech, aloud } = await road()
    const [key, value] = [kindOf('a GitHub token').value, smallValue(77)]
    const read = await aloud([FIRST, NAME_LINES[0], `The key is ${key} for now.`, VALUE_LINES[0](value), LAST].join('\n'))
    expect(read.status).toBe(200)
    const all = await answered(read)
    const asked = speech.asked.map((line) => line.text ?? '')
    expect(asked.length).toBe(1)
    for (const piece of [key, value]) expect([holdsNone(all, piece, madePlain), holdsNone(asked[0], piece, madePlain)]).toEqual([true, true])
    expect(asked[0].split('\n')).toEqual(expect.arrayContaining([FIRST, LEFT_OUT, LAST]))
  })
})
