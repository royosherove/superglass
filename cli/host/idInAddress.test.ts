import { afterEach, describe, expect, it } from 'vitest'
import { ArchClient } from '../client'
import type { AgentList, Check, Report } from './checks'
import { doctorReport } from './look'
import { answersBy, farServer } from './testing'
import type { FarServer } from './testing'
import { tryAgent } from './tryAgent'
import { doctorWords } from './words'

/** A trial of an agent whose id cannot stand in an address: no request is made of it, and its line of the report says so. */

/** A wait that no row reaches. */
const LONG = 20_000
const [HIGH, LOW] = [String.fromCharCode(0xd83d), String.fromCharCode(0xdc00)]

let far: FarServer | undefined

afterEach(async () => {
  await far?.close()
  far = undefined
})

const check = (report: Report, id: string): Check | undefined => report.checks.find((candidate) => candidate.id === id)

describe('an agent whose id holds half of a mark of two', () => {
  it.each([
    ['the first half alone', HIGH],
    ['the second half alone', LOW],
    ['a half between letters', `draft${HIGH}er`],
    ['the two halves the wrong way round', `${LOW}${HIGH}`],
  ])('is not asked, and the line of the trial says that its id cannot stand in an address: %s', async (_, id) => {
    far = await farServer(
      answersBy({
        'GET /api/health': { ok: true, name: 'arch3d', api: 1, workspace: '/srv/superglass/no-such-folder-here', diagrams: 7, app: true },
        'GET /api/agent/harnesses': { default: id, trial: true, harnesses: [{ id, name: 'Drafting agent', installed: true }] },
      }),
    )
    const client = new ArchClient(far.url)
    const told: string[] = []
    const report = await doctorReport(client, {}, (running: boolean, agents: AgentList | null) => tryAgent(client, running, agents, ({ name }) => void told.push(name), LONG), LONG)
    expect(check(report, 'trial')).toEqual({ id: 'trial', status: '?', says: doctorWords.trialNoPart('Drafting agent') })
    expect(check(report, 'server')?.status).toBe('ok')
    expect([far.asked.filter((one) => one.startsWith('POST ')).length, told.length]).toEqual([0, 0])
  })
})
