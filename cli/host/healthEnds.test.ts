import type { IncomingMessage, ServerResponse } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { ArchClient } from '../client'
import { EXIT } from '../errors'
import { HEALTH_WAIT_SECONDS } from './checks'
import { doctorReport } from './look'
import { answersBy, farServer, withoutEnd } from './testing'
import type { FarServer } from './testing'
import { doctorWords } from './words'

/** The health question to a server whose answer does not end: the wait ends by itself, by its time or by the most bytes of a health. */

/** The wait that a row hands the question, in thousandths of a second. */
const SHORT = 300
/** A wait that no row reaches: what ends a question that is handed it is the most bytes of a health. */
const LONG = 20_000
/** The bound of a row: a question that does not end fails its row here. */
const ROW = { timeout: 4_000 }

const HEALTH = 'GET /api/health'
const HONEST = { ok: true, name: 'arch3d', api: 1, workspace: '/srv/superglass/no-such-folder-here', diagrams: 7, app: true }
const FLOOD = withoutEnd['a body as fast as it is taken']

let far: FarServer | undefined

afterEach(async () => {
  await far?.close()
  far = undefined
})

async function standIn(health: unknown): Promise<{ far: FarServer; client: ArchClient }> {
  far = await farServer(answersBy({ [HEALTH]: health }))
  return { far, client: new ArchClient(far.url) }
}

describe('a health that does not end', () => {
  it.each(Object.entries(withoutEnd))('ends at the wait where the server sends %s: asked once, the connection closed', ROW, async (_, answer) => {
    const { far, client } = await standIn(answer)
    expect(await client.ask(SHORT)).toBeNull()
    expect(far.asked).toEqual([HEALTH])
    await expect.poll(far.closed).toBe(1)
  })

  it('ends at the most bytes of a health, long before the wait, where the server sends a body as fast as it is taken', ROW, async () => {
    const { far, client } = await standIn(FLOOD)
    expect(await client.health(LONG)).toBeNull()
    await expect.poll(far.closed).toBe(1)
  })

  it('is told apart from no server by whoever asks for that', ROW, async () => {
    const { far, client } = await standIn(withoutEnd['a body one blank at a time'])
    expect(await client.askInTime(SHORT)).toBe('late')
    await far.close()
    expect(await client.askInTime(LONG)).toBeNull()
  })

  it('is one plain line of doctor, which asks no more', ROW, async () => {
    const { far, client } = await standIn(FLOOD)
    const report = await doctorReport(client, {})
    expect(report.checks.find(({ id }) => id === 'server')).toEqual({ id: 'server', status: 'no', says: doctorWords.serverLate(client.url, HEALTH_WAIT_SECONDS) })
    expect(report.exit).toBe(EXIT.unavailable)
    expect(far.asked).toEqual([HEALTH])
  })

  it('says the seconds of the wait in its line', () => {
    expect(doctorWords.serverLate('http://localhost:4317', HEALTH_WAIT_SECONDS)).toBe('The server at http://localhost:4317 did not answer within 5 seconds')
  })
})

describe('an honest health', () => {
  it('that comes whole in two parts inside the wait is read as before', ROW, async () => {
    const whole = JSON.stringify(HONEST)
    const { far, client } = await standIn((_: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.write(whole.slice(0, 20))
      setTimeout(() => res.end(whole.slice(20)), 50)
    })
    expect(await client.askInTime(LONG)).toEqual(HONEST)
    expect(far.closed()).toBe(0)
  })
})
