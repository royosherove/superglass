import { afterEach, expect, it, vi } from 'vitest'
import { ArchClient, ServerUnreachable } from './client'
import { commandName } from './host/installed'
import { answersBy, farServer, switches } from './host/testing'
import type { FarServer } from './host/testing'

/**
 * What the close of a call's connection does. The error of a server that is not reached names the command as
 * it is typed here, which is asked of the disk: so it is made for a call that got no answer, and for no other.
 */

vi.mock('./host/installed', async (original) => {
  const real = await original<typeof import('./host/installed')>()
  return { ...real, commandName: vi.fn(real.commandName) }
})

const ANSWERED = 100
const HEALTH = '/api/health'
const SWITCHED = '/api/diagrams'

let far: FarServer | undefined

afterEach(async () => {
  await far?.close()
  far = undefined
})

it('makes the error of a server that is not reached once for a call that closes with no answer, and not once for a hundred answered calls before it', async () => {
  far = await farServer(answersBy({ [`GET ${HEALTH}`]: { ok: true }, [`GET ${SWITCHED}`]: switches }))
  const client = new ArchClient(far.url)
  const statuses: number[] = []
  for (let call = 0; call < ANSWERED; call += 1) statuses.push((await client.request('GET', HEALTH)).status)
  await expect(client.request('GET', SWITCHED)).rejects.toBeInstanceOf(ServerUnreachable)
  expect(statuses).toEqual(Array.from({ length: ANSWERED }, () => 200))
  expect(vi.mocked(commandName)).toHaveBeenCalledTimes(1)
})
