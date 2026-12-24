import { describe, expect, it } from 'vitest'
import { bodyOf } from '../block/blockTestkit'
import { PORT_WORD, READER_STOPPED, TOKEN_META, tokenSaid } from '../loader/loaderStates'
import { takeTheBlock } from './frameHandover'

const TOKEN = '0123456789abcdef'.repeat(2)

/** A made-up port: what the frame sent into it, and the listener that the frame laid on it. */
const madePort = () => {
  const sent: unknown[] = []
  return { sent, onmessage: null as ((event: { data: unknown }) => void) | null, postMessage: (word: unknown) => void sent.push(word) }
}

/** The window of a frame whose page holds this text, with the page that holds the frame, and what the frame was asked to show. */
function frameOf(head: string) {
  const hears: ((event: unknown) => void)[] = []
  const parent = {}
  const shown: string[] = []
  const stoppedBefore: boolean[] = []
  const frame = { document: bodyOf(head).ownerDocument, parent, addEventListener: (_kind: string, heard: (event: unknown) => void) => void hears.push(heard) }
  takeTheBlock(frame as unknown as Window, (text, say, stopped) => {
    shown.push(text)
    stoppedBefore.push(stopped)
    say('first picture')
  })
  const hand = (port: object, from: object = parent, word: unknown = PORT_WORD): void => hears.forEach((heard) => heard({ source: from, data: word, ports: [port] }))
  return { hand, shown, stoppedBefore }
}

const withItsToken = (): ReturnType<typeof frameOf> => frameOf(`<meta name="${TOKEN_META}" content="${TOKEN}">`)

describe('the handover on the side of the frame', () => {
  it('says its token first, then that it is here, and takes the next text as the text of its block, once', () => {
    const { hand, shown } = withItsToken()
    const port = madePort()
    hand(port)
    expect([port.sent, shown]).toEqual([[tokenSaid(TOKEN), 'here'], []])
    port.onmessage?.({ data: { not: 'a text' } })
    port.onmessage?.({ data: 'the block' })
    port.onmessage?.({ data: 'a second text' })
    expect([port.sent, shown]).toEqual([[tokenSaid(TOKEN), 'here', 'first picture'], ['the block']])
  })

  it('hears before the text that the reader had stopped the diagram, and takes the text after it', () => {
    const [before, first] = [withItsToken(), withItsToken()]
    const ports = [madePort(), madePort()]
    before.hand(ports[0])
    first.hand(ports[1])
    ports[0].onmessage?.({ data: READER_STOPPED })
    for (const port of ports) port.onmessage?.({ data: 'the block' })
    expect([before.shown, before.stoppedBefore, first.stoppedBefore]).toEqual([['the block'], [true], [false]])
  })

  it.each(['', '<meta name="another" content="x">', `<meta name="${TOKEN_META}">`, `<meta name="${TOKEN_META}" content="">`])('in a page that holds no token (%j) it says nothing over a port and takes no text', (head) => {
    const { hand, shown } = frameOf(head)
    const port = madePort()
    hand(port)
    port.onmessage?.({ data: 'the block' })
    expect([port.sent, port.onmessage, shown]).toEqual([[], null, []])
  })

  it('takes one port, from the page that holds it and under the word of a port alone', () => {
    const { hand, shown } = withItsToken()
    const [ofAnother, underAnotherWord, first, second] = [madePort(), madePort(), madePort(), madePort()]
    hand(ofAnother, {})
    hand(underAnotherWord, undefined, 'another word')
    hand(first)
    hand(second)
    second.onmessage?.({ data: 'the block' })
    expect([ofAnother.sent, underAnotherWord.sent, first.sent, second.sent, shown]).toEqual([[], [], [tokenSaid(TOKEN), 'here'], [], []])
  })
})
