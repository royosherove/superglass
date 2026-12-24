import { MessageChannel } from 'node:worker_threads'
import type { MessagePort } from 'node:worker_threads'
import { afterEach, describe, expect, it } from 'vitest'
import { answerTo } from '../src/solid/model/jobs'
import type { Answer } from '../src/solid/model/jobs'
import { headOfStored } from '../src/solid/model/stored'
import { binaryStl, cube } from '../src/solid/model/testing/figures'
import { meshObject, modelXml, threeMf } from '../src/solid/model/testing/threeMfFile'
import { readModelsOn } from './modelReaderScript'

const channels: MessageChannel[] = []

afterEach(() => {
  for (const { port1, port2 } of channels.splice(0)) {
    port1.close()
    port2.close()
  }
})

/** The script at work on a port of this row, in a realm of this row: never in the runner's own, where a closed road would stay closed for every row after. */
function started(realm: object): { script: MessagePort; asker: MessagePort } {
  const channel = new MessageChannel()
  channels.push(channel)
  readModelsOn(channel.port1, realm)
  return { script: channel.port1, asker: channel.port2 }
}

const said = (port: MessagePort): Promise<unknown> => new Promise((resolve) => port.once('message', resolve))

/** What the script answers for the bytes of a file. */
async function readBy(file: Blob): Promise<Answer> {
  const { asker } = started({})
  const answer = said(asker)
  asker.postMessage(new Uint8Array(await file.arrayBuffer()))
  return (await answer) as Answer
}

describe('the script of the thread that reads a model file', () => {
  it('answers a binary STL of 12 triangles with the form that the reader of the page gives, byte for byte', async () => {
    const file = binaryStl(cube())
    const here = await answerTo({ n: 0, ask: 'read', file })
    const answer = await readBy(file)
    expect(Object.keys(answer).sort()).toEqual(['ask', 'n', 'stored'])
    expect('stored' in answer && 'stored' in here && Array.from(answer.stored)).toEqual('stored' in here && Array.from(here.stored))
    expect('stored' in answer && headOfStored(answer.stored)?.triangles).toBe(12)
  })

  it('unpacks a 3MF', async () => {
    const answer = await readBy(await threeMf(modelXml(meshObject(1, cube()), [[1]])))
    expect('stored' in answer && headOfStored(answer.stored)).toMatchObject({ triangles: 12, had: 12 })
  })

  it('refuses bytes that are plain text in a word, with no form', async () => {
    const answer = await readBy(new Blob(['a letter, and no model at all\n']))
    expect(answer).toEqual({ n: 0, ask: 'read', why: 'not-binary-stl' })
  })

  it('closes the roads of the realm it is handed before it listens, and no road of the runner', () => {
    const realm: Record<string, unknown> = { fetch: () => 'open', WebSocket: () => 'open' }
    const { script } = started(realm)
    expect([realm.fetch, realm.WebSocket]).toEqual([undefined, undefined])
    expect(Object.getOwnPropertyDescriptor(realm, 'fetch')).toMatchObject({ writable: false, configurable: false })
    expect(script.listenerCount('message')).toBe(1)
    expect(typeof globalThis.fetch).toBe('function')
  })

  it('in a realm that will not let a road be closed it reads nothing and says so, once', async () => {
    const { script, asker } = started(Object.freeze({}))
    expect(await said(asker)).toBe('not-sealed')
    expect(script.listenerCount('message')).toBe(0)
  })
})
