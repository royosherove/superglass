import { describe, expect, it } from 'vitest'
import type { Health } from '../client'
import { EXIT } from '../errors'
import { examine, firstAgent, nodeIsEnough, readAgentList, readTrial, saysHosted } from './checks'
import type { AgentList, Check, Local, Seen, Trial } from './checks'
import { doctorWords, NOT_SEEN } from './words'

const HEALTH: Health = { ok: true, name: 'arch3d', api: 1, workspace: '/home/ada/superglass-diagrams', diagrams: 3, app: true, pid: 4242 }
const WHOLE: Local = { writable: true, tools: true, pictures: 'here' }
const CLAUDE = { id: 'claude', name: 'Claude Code', installed: true, version: '2.1.0' }
const KIRO_NOTE = 'Install Kiro CLI (kiro.dev), then run "kiro-cli login".'
const AGENTS: AgentList = { first: 'claude', agents: [CLAUDE, { id: 'kiro', name: 'Kiro CLI', installed: false, note: KIRO_NOTE }] }

function seen(over: Partial<Seen> = {}): Seen {
  return { version: '0.1.0', node: '26.13.1', nodeAsked: '22.12', address: 'http://127.0.0.1:4317', stop: 'npx superglass stop', port: '', health: HEALTH, agents: AGENTS, local: WHOLE, network: false, ...over }
}

const line = (checks: readonly Check[], id: string): Check => {
  const found = checks.find((check) => check.id === id)
  if (!found) throw new Error(`no line "${id}"`)
  return found
}

const ORDER = ['command', 'server', 'page', 'workspace', 'writable', 'tools', 'agent:claude', 'agent:kiro', 'pictures']

describe('what doctor says of a server on this computer', () => {
  it('says ok for every part that is there, in one order, and ends with who can reach the app', () => {
    const report = examine(seen())
    expect(report.checks.map((check) => check.id)).toEqual(ORDER)
    expect(report.checks.filter((check) => check.id !== 'agent:kiro').every((check) => check.status === 'ok')).toBe(true)
    expect(line(report.checks, 'workspace').says).toBe('Workspace: /home/ada/superglass-diagrams (3 diagrams)')
    expect(line(report.checks, 'server').says).toContain('http://127.0.0.1:4317')
    expect(report).toMatchObject({ running: true, here: true, exit: EXIT.ok, reach: doctorWords.reachedHere })
  })

  it('names the agent the chat starts with, and an agent that is not installed with the server’s own line and no other', () => {
    const { checks, exit } = examine(seen())
    expect(line(checks, 'agent:claude')).toEqual({ id: 'agent:claude', status: 'ok', says: 'Agent: Claude Code is installed, version 2.1.0. The chat starts with this one; one agent is enough.' })
    expect(line(checks, 'agent:kiro')).toEqual({ id: 'agent:kiro', status: 'no', says: `Agent: Kiro CLI is not installed. ${KIRO_NOTE}` })
    // An agent can be added later: the app is whole without one.
    expect(exit).toBe(EXIT.ok)
  })

  it('says that nobody is signed in where the server knows it, once: in the server’s words where it has them', () => {
    const note = 'Not signed in yet: run "kiro-cli login" in a terminal, then try again.'
    const agents: AgentList = { first: 'claude', agents: [CLAUDE, { id: 'kiro', name: 'Kiro CLI', installed: true, version: '3.5.0', note, signedOut: true }] }
    expect(line(examine(seen({ agents })).checks, 'agent:kiro')).toEqual({ id: 'agent:kiro', status: 'no', says: `Agent: Kiro CLI is installed, version 3.5.0. ${note}` })
    const bare: AgentList = { first: 'claude', agents: [CLAUDE, { id: 'kiro', name: 'Kiro CLI', installed: true, version: '3.5.0', signedOut: true }] }
    expect(line(examine(seen({ agents: bare })).checks, 'agent:kiro').says).toBe('Agent: Kiro CLI is installed, version 3.5.0, and nobody is signed in.')
  })

  it('says that no agent is installed, the first one too, and still exits with 0', () => {
    const agents: AgentList = { first: 'claude', agents: [{ id: 'claude', name: 'Claude Code', installed: false, note: 'Install it with npm.' }] }
    const report = examine(seen({ agents }))
    expect(line(report.checks, 'agent:claude')).toMatchObject({ status: 'no', says: 'Agent (the chat starts with this one): Claude Code is not installed. Install it with npm.' })
    expect(report.exit).toBe(EXIT.ok)
  })

  it('lets a server’s sentence that names the agent stand alone: nothing is said twice', () => {
    const missing = 'Kiro CLI is not installed on this machine. Install Kiro CLI (kiro.dev), then run "kiro-cli login".'
    const signedOut = 'Nobody is signed in to Codex on this server.'
    const agents: AgentList = { first: 'claude', agents: [CLAUDE, { id: 'kiro', name: 'Kiro CLI', installed: false, note: missing }, { id: 'codex', name: 'Codex', installed: true, signedOut: true, note: signedOut }] }
    const { checks } = examine(seen({ agents }))
    expect(line(checks, 'agent:kiro')).toMatchObject({ status: 'no', says: `Agent: ${missing}` })
    expect(line(checks, 'agent:codex')).toMatchObject({ status: 'no', says: `Agent: ${signedOut}` })
  })

  it('says why the file of more agents is not used', () => {
    const { checks } = examine(seen({ agents: { ...AGENTS, settingsError: 'agent.json is not used: there is no such file.' } }))
    expect(checks.map((check) => check.id)).toEqual([...ORDER.slice(0, 8), 'agent-settings', 'pictures'])
    expect(line(checks, 'agent-settings')).toMatchObject({ status: 'no', says: "The agent's settings: agent.json is not used: there is no such file." })
  })

  it('says "?" for the agent where the server does not list its agents', () => {
    const { checks, exit } = examine(seen({ agents: null }))
    expect(line(checks, 'agent')).toEqual({ id: 'agent', status: '?', says: doctorWords.agentsNotSaid })
    expect(exit).toBe(EXIT.ok)
  })

  it.each([
    ['the page is not built', { health: { ...HEALTH, app: false } }, 'page', doctorWords.noPage, 'npm run build'],
    ['the agent’s tools are not built', { local: { ...WHOLE, tools: false } }, 'tools', doctorWords.noTools, 'npm run build'],
    ['the workspace cannot be written', { local: { ...WHOLE, writable: false } }, 'writable', doctorWords.notWritable('npx superglass stop'), 'npx superglass start --dir <folder>'],
  ] as const)('exits with 1 when %s, and gives the line to copy', (_name, over, id, says, copy) => {
    const report = examine(seen(over))
    expect(line(report.checks, id)).toEqual({ id, status: 'no', says })
    expect(says).toContain(copy)
    expect(report.exit).toBe(EXIT.failed)
    expect(report.checks.map((check) => check.id)).toEqual(ORDER)
    expect(report.reach).toBe(doctorWords.reachedHere)
  })

  it('does not say this installation’s tools of a server that runs from another installation: "?", and exit 0', () => {
    const report = examine(seen({ local: { ...WHOLE, tools: null } }))
    expect(line(report.checks, 'tools')).toEqual({ id: 'tools', status: '?', says: doctorWords.toolsOfAnother })
    expect(report.checks.map((check) => check.id)).toEqual(ORDER)
    expect(report.exit).toBe(EXIT.ok)
  })

  it('says what still exports and how to add Chromium where pictures cannot be made, and exits with 0', () => {
    const report = examine(seen({ local: { ...WHOLE, pictures: 'no-chromium' } }))
    expect(line(report.checks, 'pictures')).toEqual({ id: 'pictures', status: 'no', says: doctorWords.noPictures })
    expect(doctorWords.noPictures).toContain('SVG, PowerPoint and JSON exports work without it')
    expect(doctorWords.noPictures).toContain('npx playwright-core install chromium')
    expect(report.exit).toBe(EXIT.ok)
  })

  it('never says "this computer only" of a server that listens beyond it, and gives the line that runs it for this computer alone', () => {
    const report = examine(seen({ network: true }))
    expect(report.reach).toBe(doctorWords.reachedNetwork('npx superglass stop'))
    expect(report.reach).toMatch(/^Reached from: this computer AND every computer that reaches it over a network/)
    expect(report.reach).toContain('npx superglass stop, then npx superglass start')
    expect(report.reach).toContain('Nothing asks who a person is')
  })

  it('says "?" and not "no" for a Node older than the one this installation asks for', () => {
    const { checks, exit } = examine(seen({ node: '20.19.0' }))
    expect(line(checks, 'command')).toMatchObject({ status: '?', says: expect.stringContaining('made for Node 22.12 or newer') })
    expect(exit).toBe(EXIT.ok)
    expect(line(examine(seen({ nodeAsked: null, node: '18.0.0' })).checks, 'command').status).toBe('ok')
  })
})

describe('what doctor says when no server answers', () => {
  const report = examine(seen({ health: null, agents: null, local: null }))

  it('exits with 5 and gives the one line that starts the app', () => {
    expect(report).toMatchObject({ running: false, here: false, exit: EXIT.unavailable })
    expect(line(report.checks, 'server')).toEqual({ id: 'server', status: 'no', says: 'No server answers at http://127.0.0.1:4317. To start the app on this computer: npx superglass start' })
  })

  it('keeps the order, says "?" for what only a server can tell, and still ends with who can reach the app', () => {
    expect(report.checks.map((check) => check.id)).toEqual(['command', 'server', 'page', 'workspace', 'writable', 'tools', 'agent', 'pictures'])
    expect(report.checks.slice(2).every((check) => check.status === '?' && check.says.endsWith('not known until a server answers'))).toBe(true)
    expect(report.reach).toBe(doctorWords.reachedHere)
  })
})

describe('what doctor says of a server that is not on this computer', () => {
  const hosted: AgentList = { ...AGENTS, place: 'hosted', placeName: 'the team’s Superglass' }
  const FAR = ['writable', 'tools', 'pictures']

  it.each([
    ['a server that says it is hosted', hosted],
    ['a server whose workspace is no folder here', AGENTS],
  ] as const)('says only what the server says for %s: three "?" lines and no fact of this computer', (_name, agents) => {
    const report = examine(seen({ agents, local: null }))
    expect(report.here).toBe(false)
    expect(report.checks.map((check) => check.id)).toEqual(ORDER)
    for (const id of FAR) expect(line(report.checks, id)).toMatchObject({ status: '?', says: expect.stringContaining(NOT_SEEN) })
    expect(report.checks.filter((check) => check.status === '?').map((check) => check.id)).toEqual(FAR)
    // What the server says stays: its workspace, its page, its agents.
    expect(line(report.checks, 'workspace')).toMatchObject({ status: 'ok', says: 'Workspace: /home/ada/superglass-diagrams (3 diagrams)' })
    expect(line(report.checks, 'agent:claude').status).toBe('ok')
    expect(report.exit).toBe(EXIT.ok)
  })

  it('reads the last line from where the server says it runs', () => {
    expect(examine(seen({ agents: hosted, local: null })).reach).toBe(doctorWords.reachedHosted('the team’s Superglass'))
    expect(examine(seen({ agents: { ...AGENTS, place: 'hosted' }, local: null })).reach).toBe(doctorWords.reachedHosted('a hosted server'))
    expect(examine(seen({ local: null })).reach).toBe(doctorWords.reachedElsewhere)
  })

  it('gives no line to build with for a page that is missing there', () => {
    const { checks, exit } = examine(seen({ health: { ...HEALTH, app: false }, agents: hosted, local: null }))
    expect(line(checks, 'page')).toEqual({ id: 'page', status: 'no', says: doctorWords.noPageThere })
    expect(doctorWords.noPageThere).not.toContain('npm')
    expect(exit).toBe(EXIT.failed)
  })
})

describe('reading the server’s list of agents', () => {
  it('takes the fields the lines need and nothing else', () => {
    const body = {
      default: 'claude',
      harnesses: [{ ...CLAUDE, models: [{ id: 'opus', name: 'Opus' }] }, { id: 'kiro', name: 'Kiro CLI', installed: true, signedOut: true, note: 'Sign in.' }, 'not an agent'],
      place: 'hosted',
      placeName: 'Team',
      configError: 'agent.json is not used.',
      tutorials: true,
    }
    expect(readAgentList(body)).toEqual({
      first: 'claude',
      agents: [{ ...CLAUDE, note: undefined }, { id: 'kiro', name: 'Kiro CLI', installed: true, version: undefined, note: 'Sign in.', signedOut: true }],
      place: 'hosted',
      placeName: 'Team',
      settingsError: 'agent.json is not used.',
    })
  })

  it('answers null for what is not such a list', () => {
    for (const body of [null, 'text', {}, { default: 'claude' }, { harnesses: [] }]) expect(readAgentList(body)).toBeNull()
  })

  it('knows a hosted server by the word the server says', () => {
    expect(saysHosted({ ...AGENTS, place: 'hosted' })).toBe(true)
    expect(saysHosted({ ...AGENTS, place: 'this-computer' })).toBe(false)
    expect(saysHosted(AGENTS)).toBe(false)
    expect(saysHosted(null)).toBe(false)
  })
})

describe('whether a Node is new enough', () => {
  it.each([
    ['22.12.0', true],
    ['22.13.1', true],
    ['26.0.0', true],
    ['22.11.9', false],
    ['20.19.0', false],
  ] as const)('%s against 22.12: %s', (node, enough) => {
    expect(nodeIsEnough(node, '22.12')).toBe(enough)
  })
})

describe('the line of --try-agent', () => {
  const HOW = { install: 'npm install -g @anthropic-ai/claude-code', login: 'claude login', key: 'export ANTHROPIC_API_KEY=<your key>' }
  const answered = (over: Partial<Extract<Trial, { state: 'answered' }>>): Trial => ({ state: 'answered', name: 'Claude Code', ok: false, cause: 'unknown', says: '', how: HOW, ...over })
  const tried = (trial: Trial | null | undefined, over: Partial<Seen> = {}) => examine(seen({ trial, ...over }))

  it('is not there unless the trial was asked for', () => {
    expect(tried(undefined).checks.map((check) => check.id)).toEqual(ORDER)
  })

  it('stands after the agents and before pictures, and says "answers" only for an agent that said the asked word', () => {
    const report = tried(answered({ ok: true, says: 'ready' }))
    expect(report.checks.map((check) => check.id)).toEqual([...ORDER.slice(0, 8), 'trial', 'pictures'])
    expect(line(report.checks, 'trial')).toEqual({ id: 'trial', status: 'ok', says: 'Claude Code answers' })
    expect(report.exit).toBe(EXIT.ok)
  })

  it.each([
    ['signed-out', 'Claude Code does not answer: nobody is signed in to it. Sign in with: claude login'],
    ['not-installed', 'Claude Code does not answer: it is not installed. Install it with: npm install -g @anthropic-ai/claude-code'],
    ['no-key', 'Claude Code does not answer: it has no key to use. Set one in the terminal that starts the server: export ANTHROPIC_API_KEY=<your key>'],
    ['timeout', 'Claude Code does not answer: it gave no answer in time. A first start can be slow. Then try again: npx superglass doctor --try-agent'],
  ])('gives the cause %s in one sentence that ends with what to do, and exits with 1', (cause, says) => {
    const report = tried(answered({ cause }))
    expect(line(report.checks, 'trial')).toEqual({ id: 'trial', status: 'no', says })
    expect(report.exit).toBe(EXIT.failed)
  })

  it('gives a hosted server’s own sentence of who can add or sign in an agent, and no line for a terminal', () => {
    const says = line(tried(answered({ cause: 'signed-out', how: { add: 'Whoever set this server up signs the agent in.' } })).checks, 'trial').says
    expect(says).toBe('Claude Code does not answer: nobody is signed in to it. Whoever set this server up signs the agent in.')
  })

  it('says the agent’s own words where nobody knows the cause, also a cause a newer server names: never a guess, never "answers"', () => {
    for (const cause of ['unknown', 'a-cause-of-tomorrow']) {
      const says = line(tried(answered({ cause, says: 'I cannot help with that.' })).checks, 'trial').says
      expect(says).toBe('Claude Code does not answer: it did not say the word it was asked for. It said: I cannot help with that.')
    }
  })

  it('tells the server’s sentence about an agent that said nothing as what happened, never as words the agent said', () => {
    const says = line(tried(answered({ cause: 'unknown', says: 'Claude Code ended without an answer.' })).checks, 'trial').says
    expect(says).toBe('Claude Code does not answer: it ended without an answer.')
    expect(line(tried(answered({ cause: 'unknown', says: '' })).checks, 'trial').says).toBe('Claude Code does not answer: it did not say the word it was asked for.')
  })

  it('says "?" where nothing was asked: no server, no trial on that server, no agent, or the server would not ask now', () => {
    expect(line(tried(null, { health: null }).checks, 'trial')).toEqual({ id: 'trial', status: '?', says: doctorWords.trialUnknown })
    expect(line(tried({ state: 'no-route' }).checks, 'trial')).toEqual({ id: 'trial', status: '?', says: 'This server cannot try an agent yet.' })
    expect(line(tried({ state: 'no-agent' }).checks, 'trial')).toEqual({ id: 'trial', status: '?', says: 'This server offers no agent to try.' })
    const refused = tried({ state: 'refused', says: 'Claude Code was tried a moment ago. Try it again in 7 seconds.' })
    expect(line(refused.checks, 'trial')).toEqual({ id: 'trial', status: '?', says: 'The agent was not asked. Claude Code was tried a moment ago. Try it again in 7 seconds.' })
    expect(refused.exit).toBe(EXIT.ok)
  })

  it('reads the server’s answer: an answer, no such route, or the server’s own refusal', () => {
    const list = readAgentList({ default: 'claude', harnesses: [{ id: 'claude', name: 'Claude Code', installed: true, how: { login: 'claude login', odd: 7 } }] })
    const agent = firstAgent(list)
    if (!agent) throw new Error('the list names its first agent')
    expect(agent.how).toEqual({ login: 'claude login' })
    expect(readTrial(200, { ok: true, says: 'ready', ms: 40 }, agent)).toEqual({ state: 'answered', name: 'Claude Code', ok: true, cause: 'unknown', says: 'ready', how: { login: 'claude login' } })
    expect(readTrial(200, { ok: false, cause: 'signed-out', says: 'Not logged in', ms: 40 }, agent)).toMatchObject({ state: 'answered', ok: false, cause: 'signed-out' })
    expect(readTrial(404, { error: 'There is no POST /api/agent/harnesses/claude/trial.' }, agent)).toEqual({ state: 'no-route' })
    expect(readTrial(405, null, agent)).toEqual({ state: 'no-route' })
    expect(readTrial(429, { error: 'Claude Code was tried a moment ago. Try it again in 7 seconds.', code: 'trial-too-soon' }, agent)).toEqual({ state: 'refused', says: 'Claude Code was tried a moment ago. Try it again in 7 seconds.' })
    expect(readTrial(500, null, agent)).toEqual({ state: 'refused', says: 'The server answered 500.' })
    expect(firstAgent(null)).toBeUndefined()
    expect(firstAgent({ first: 'gone', agents: [] })).toBeUndefined()
  })
})

describe('pictures', () => {
  it('are not said of a server that runs from another installation, which draws them with what IT carries: "?", and exit 0', () => {
    const report = examine(seen({ local: { ...WHOLE, tools: null, pictures: null } }))
    expect(line(report.checks, 'pictures')).toEqual({ id: 'pictures', status: '?', says: doctorWords.picturesOfAnother })
    expect(doctorWords.picturesOfAnother).toContain('cannot be seen from here')
    expect(report.exit).toBe(EXIT.ok)
  })

  it('say which part is missing: the browser, or the package that starts it', () => {
    expect(line(examine(seen({ local: { ...WHOLE, pictures: 'no-package' } })).checks, 'pictures')).toEqual({ id: 'pictures', status: 'no', says: doctorWords.noPicturePackage })
    expect(doctorWords.noPicturePackage).toContain('SVG, PowerPoint and JSON exports work without it')
  })
})

describe('the line of a server that stands behind an address with a sign-in', () => {
  const URL = 'https://arch3d.example.com'
  const behind = (front: NonNullable<Health['front']>) => examine(seen({ health: { ...HEALTH, front } }))

  it('is not there for a server that has no such address', () => {
    expect(examine(seen()).checks.map((check) => check.id)).toEqual(ORDER)
  })

  it('stands after the server’s own line and says what has come through the second door', () => {
    const signedIn = behind({ url: URL, seen: 'signed-in' })
    expect(signedIn.checks.map((check) => check.id)).toEqual(['command', 'server', 'address', ...ORDER.slice(2)])
    expect(line(signedIn.checks, 'address')).toEqual({ id: 'address', status: 'ok', says: `People sign in at ${URL}` })
    expect(line(behind({ url: URL, seen: 'health-only' }).checks, 'address')).toEqual({ id: 'address', status: 'ok', says: `People are to sign in at ${URL}. The load balancer reaches the server; nobody has signed in through it yet` })
    const unasked = behind({ url: URL, seen: 'nothing' })
    expect(line(unasked.checks, 'address')).toEqual({ id: 'address', status: '?', says: `People are to sign in at ${URL}. No load balancer has asked this server yet` })
    // The app is whole behind its port forward whatever the second door has seen.
    expect(unasked.exit).toBe(EXIT.ok)
  })

  it('says why the latest request there was turned away, by the word the server names, and never guesses at a word it does not know', () => {
    expect(line(behind({ url: URL, seen: 'health-only', refused: 'no-proof' }).checks, 'address').says).toBe(
      `People are to sign in at ${URL}. The load balancer reaches the server; nobody has signed in through it yet. The latest request that was turned away there: it came without the load balancer's signed header`,
    )
    expect(line(behind({ url: URL, seen: 'signed-in', refused: 'host' }).checks, 'address').says).toBe(`People sign in at ${URL}. The latest request that was turned away there: it named another address than ${URL}`)
    for (const cause of ['token', 'signer', 'expired', 'key', 'site']) expect(doctorWords.addressRefused(cause, URL)).not.toContain('names the cause')
    expect(doctorWords.addressRefused('a-word-of-tomorrow', URL)).toBe('The latest request that was turned away there: the server names the cause "a-word-of-tomorrow"')
  })
})

describe('who can reach an app that has a sign-in in front', () => {
  it('says the address and the port forward of an app asked through its forward', () => {
    const report = examine(seen({ health: { ...HEALTH, front: { url: 'https://arch3d.example.com', seen: 'signed-in' } }, agents: { ...AGENTS, place: 'hosted', placeName: 'Team Superglass' }, local: null }))
    expect(report.reach).toBe('Reached from: a browser, by whoever signs in at https://arch3d.example.com; and by whoever brings its port to their own computer, whom nothing asks who they are: do not open that port to a network.')
  })

  it('says of an address that sent the command to its sign-in what a program does instead, and never "this computer only"', () => {
    const signIn = 'https://arch3d.example.com asks for a sign-in in a browser, which a program cannot give.'
    const report = examine(seen({ address: 'https://arch3d.example.com', health: null, agents: null, local: null, signIn }))
    expect(line(report.checks, 'server')).toEqual({ id: 'server', status: 'no', says: signIn })
    expect(report.reach).toBe('Reached from: a browser, by whoever signs in at https://arch3d.example.com.')
    expect(report.exit).toBe(EXIT.unavailable)
  })
})
