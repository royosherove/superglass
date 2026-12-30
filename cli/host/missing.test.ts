import { describe, expect, it } from 'vitest'
import type { Health } from '../client'
import { EXIT } from '../errors'
import { examine } from './checks'
import type { Check, Report, Seen, Status } from './checks'
import { missingText } from './missing'
import { doctorWords } from './words'

const REACH = 'Reached from: this computer only.'

const line = (status: Status) => (id: string, says = `the line of ${id}`): Check => ({ id, status, says })
const ok = line('ok')
const no = line('no')
const unknown = line('?')

/** What `doctor` looks at on a computer where nothing is missing: one agent, the one the chat starts with. */
const SOUND = [ok('command'), ok('server'), ok('page'), ok('workspace'), ok('writable'), ok('tools'), ok('agent:claude'), ok('pictures')]

/** The report of that computer with these lines in the place of its lines of the same id; a line of another id stands before the pictures'. */
function report(...lines: Check[]): Report {
  const added = lines.filter((other) => !SOUND.some((check) => check.id === other.id))
  const checks = SOUND.flatMap((check) => [...(check.id === 'pictures' ? added : []), lines.find((turned) => turned.id === check.id) ?? check])
  return { url: 'http://127.0.0.1:4317', running: true, here: true, checks, reach: REACH, exit: EXIT.ok }
}

describe('what start prints of doctor’s report', () => {
  it('is who can reach the app alone, with no line "ok", where nothing is missing', () => {
    expect(missingText(report())).toBe(REACH)
  })

  it.each(['page', 'writable', 'tools'])('has the line "no" of a part the app needs (%s), then an empty line and who can reach the app', (id) => {
    expect(missingText(report(no(id))).split('\n')).toEqual([`no   the line of ${id}`, '', REACH])
  })

  it('has the lines "?" in the report’s order', () => {
    expect(missingText(report(unknown('tools'), unknown('command'), unknown('address'))).split('\n')).toEqual(['?    the line of command', '?    the line of tools', '?    the line of address', '', REACH])
  })

  it('has the first agent’s line alone where no agent is installed', () => {
    const first = doctorWords.agentMissing('Claude Code', true, undefined)
    expect(missingText(report(no('agent:claude', first), no('agent:kiro'), no('agent:codex'))).split('\n')).toEqual([`no   ${first}`, '', REACH])
  })

  it('has the first agent’s line where nobody is signed in to it and no other agent is installed', () => {
    const first = doctorWords.agentSignedOut('Claude Code', '2.1.0', undefined)
    expect(missingText(report(no('agent:claude', first), no('agent:kiro'))).split('\n')).toEqual([`no   ${first}`, '', REACH])
  })

  it('has no agent’s line where one agent is installed and signed in, whichever it is', () => {
    expect(missingText(report(no('agent:kiro')))).toBe(REACH)
    expect(missingText(report(no('agent:claude'), ok('agent:kiro')))).toBe(REACH)
  })

  it('has the line of an error in the agents’ settings, also while an agent is installed and signed in', () => {
    expect(missingText(report(no('agent-settings'))).split('\n')).toEqual(['no   the line of agent-settings', '', REACH])
  })

  it('has the line of the pictures where they cannot be taken, and none where that is not known', () => {
    expect(missingText(report(no('pictures'))).split('\n')).toEqual(['no   the line of pictures', '', REACH])
    expect(missingText(report(unknown('pictures')))).toBe(REACH)
  })

  it('has the line that no server answers above the lines of what is not known until one does', () => {
    expect(missingText(report(no('server'), unknown('page'), unknown('agent'))).split('\n')).toEqual(['no   the line of server', '?    the line of page', '?    the line of agent', '', REACH])
  })
})

describe('what start prints of a report that doctor’s own maker made', () => {
  const HEALTH: Health = { ok: true, name: 'superglass', api: 1, workspace: '/home/ada/superglass-diagrams', diagrams: 3, app: true, pid: 4242 }
  const SOUND_COMPUTER: Seen = {
    version: '0.1.0',
    node: '26.13.1',
    nodeAsked: '22.12',
    address: 'http://127.0.0.1:4317',
    stop: 'npx superglass stop',
    port: '',
    health: HEALTH,
    agents: { first: 'claude', agents: [{ id: 'claude', name: 'Claude Code', installed: true, version: '2.1.0' }] },
    local: { writable: true, tools: true, pictures: 'here' },
    network: false,
    tabs: 2,
  }
  /** The states in which the maker does not know a thing, each with what it is. */
  const NOT_KNOWN: [string, Partial<Seen>][] = [
    ['no server answers', { health: null, agents: null, local: null }],
    ['the server is not this computer’s and names no agents', { agents: null, local: null }],
    ['the server runs from another installation', { local: { writable: true, tools: null, pictures: null } }],
    ['Node is older than the app asks for', { node: '20.19.0' }],
    ['nobody has asked at the address with a sign-in yet', { health: { ...HEALTH, front: { url: 'https://diagrams.example.com', seen: 'nothing' } } }],
  ]

  it('has no line of the report where nothing is missing', () => {
    const sound = examine(SOUND_COMPUTER)
    expect(sound.checks.map((check) => check.status)).toEqual(sound.checks.map(() => 'ok'))
    expect(sound.checks.map((check) => check.says)).toContain(doctorWords.openTabs(2))
    expect(missingText(sound)).toBe(sound.reach)
  })

  it.each(NOT_KNOWN)('has each thing of the report that is not known but the pictures, where %s', (_state, over) => {
    const made = examine({ ...SOUND_COMPUTER, ...over })
    const notKnown = made.checks.filter((check) => check.status === '?' && check.id !== 'pictures')
    expect(notKnown).not.toEqual([])
    const says = made.running ? notKnown.map((check) => check.says) : [doctorWords.untilAServer]
    expect(missingText(made).split('\n').filter((printed) => printed.startsWith('?'))).toEqual(says.map((said) => `?    ${said}`))
  })

  it('walks, in those states, each thing the maker can call not known', () => {
    const walked = NOT_KNOWN.flatMap(([, over]) => examine({ ...SOUND_COMPUTER, ...over }).checks.filter((check) => check.status === '?').map((check) => check.id))
    expect([...new Set(walked)].sort()).toEqual(['address', 'agent', 'command', 'page', 'pictures', 'tools', 'workspace', 'writable'])
  })
})
