import { afterEach, describe, expect, it, vi } from 'vitest'
import { FILES_A_MESSAGE } from '../api/chatFiles'
import { MOST_FOLDER } from '../ui/agent/folderMemory'
import { AgentApiError, createAgentClient, parseAgentEvent, parseChatList, parseChatRecord, parseFilePlaces, parseFolderDialog, parseHarnessList } from './agent'
import type { AgentEvent, AgentStreamSignal, EventSourceLike } from './agent'

/** A small fake of `/api`: answers by method and path, and remembers what was asked. */
function fakeServer(routes: Record<string, (body: unknown) => { status: number; body?: unknown; raw?: string } | 'network-error'>) {
  const calls: Array<{ method: string; path: string; body: unknown }> = []
  const fetchFake = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const path = String(input)
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined
    calls.push({ method, path, body })
    const route = routes[`${method} ${path}`]
    const answer = route ? route(body) : { status: 404 }
    if (answer === 'network-error') throw new TypeError('Failed to fetch')
    const payload = answer.raw ?? (answer.body === undefined ? '' : JSON.stringify(answer.body))
    return new Response(answer.status === 204 ? null : payload, { status: answer.status })
  }) as typeof fetch
  return { fetch: fetchFake, calls }
}

/**
 * A stand-in for `fetch` that never answers but obeys its signal: the request ends as the browser ends one whose
 * asker gave up, and never by itself. `half`: the answer's head comes at once and its body never does.
 */
function neverAnswers(half = false) {
  const net = { asked: [] as string[], givenUp: 0, fetch: undefined as unknown as typeof fetch }
  net.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    net.asked.push(String(input))
    const ended = new Promise<never>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        net.givenUp += 1
        reject(new DOMException('The operation was aborted.', 'AbortError'))
      })
    })
    return half ? Promise.resolve({ ok: true, status: 200, json: () => ended } as unknown as Response) : ended
  }) as typeof fetch
  return net
}

/** A stand-in for the browser's EventSource that a test feeds by hand. */
class FakeStream implements EventSourceLike {
  readyState = 0
  closed = false
  readonly url: string
  private readonly listeners = new Map<string, Array<(event: { data?: unknown }) => void>>()

  constructor(url: string) {
    this.url = url
  }
  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }
  close(): void {
    this.closed = true
    this.readyState = 2
  }
  emit(type: string, data?: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(data === undefined ? {} : { data: JSON.stringify(data) })
  }
  open(): void {
    this.readyState = 1
    this.emit('open')
  }
}

const HARNESSES = {
  default: 'claude',
  harnesses: [
    { id: 'kiro', name: 'Kiro CLI', installed: true, version: '1.19.4' },
    { id: 'claude', name: 'Claude Code', installed: true, version: '2.0.31' },
    { id: 'codex', name: 'Codex CLI', installed: false, note: 'npm install -g @openai/codex' },
  ],
}

describe('the agent client', () => {
  it('lists the harnesses with the default first', async () => {
    const server = fakeServer({ 'GET /api/agent/harnesses': () => ({ status: 200, body: HARNESSES }) })
    const list = await createAgentClient({ fetch: server.fetch }).harnesses()
    expect(list.default).toBe('claude')
    expect(list.harnesses.map((h) => h.id)).toEqual(['claude', 'kiro', 'codex'])
    expect(list.harnesses[2]).toEqual({ id: 'codex', name: 'Codex CLI', installed: false, note: 'npm install -g @openai/codex' })
    expect(list.configError).toBeUndefined()
  })

  it('asks the server to look again, and passes on what is wrong with agent.json', async () => {
    const server = fakeServer({ 'GET /api/agent/harnesses?refresh=1': () => ({ status: 200, body: { ...HARNESSES, configError: 'agent.json: "program" is missing in the harness "mine".' } }) })
    const list = await createAgentClient({ fetch: server.fetch }).harnesses(true)
    expect(server.calls[0].path).toBe('/api/agent/harnesses?refresh=1')
    expect(list.configError).toBe('agent.json: "program" is missing in the harness "mine".')
  })

  it('has the server forget a chat, whether or not it knows it', async () => {
    const server = fakeServer({ 'DELETE /api/agent/chats/c1': () => ({ status: 200, body: { chatId: 'c1', forgotten: true } }) })
    const client = createAgentClient({ fetch: server.fetch })
    await expect(client.forgetChat('c1')).resolves.toBeUndefined()
    await expect(client.forgetChat('never-existed')).resolves.toBeUndefined()
    expect(server.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['DELETE /api/agent/chats/c1', 'DELETE /api/agent/chats/never-existed'])
  })

  it('says "not available on this server yet" for a 501', async () => {
    const server = fakeServer({ 'GET /api/agent/harnesses': () => ({ status: 501, body: { error: 'The agent chat is not part of this build yet.' } }) })
    const failure = await createAgentClient({ fetch: server.fetch }).harnesses().catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(AgentApiError)
    expect((failure as AgentApiError).reason).toBe('unavailable')
    expect((failure as AgentApiError).message).toBe('The agent chat is not available on this server yet.')
  })

  it('tells a missing server from a refusal', async () => {
    const down = createAgentClient({ fetch: fakeServer({ 'GET /api/agent/harnesses': () => 'network-error' }).fetch })
    expect(((await down.harnesses().catch((e: unknown) => e)) as AgentApiError).reason).toBe('no-server')
    // A dev server or a static host: 404 without our JSON, or a page of its own with 200.
    const plain = createAgentClient({ fetch: fakeServer({}).fetch })
    expect(((await plain.harnesses().catch((e: unknown) => e)) as AgentApiError).reason).toBe('no-server')
    const page = createAgentClient({ fetch: fakeServer({ 'GET /api/agent/harnesses': () => ({ status: 200, raw: '<!doctype html><html></html>' }) }).fetch })
    expect(((await page.harnesses().catch((e: unknown) => e)) as AgentApiError).reason).toBe('no-server')
    const refused = createAgentClient({ fetch: fakeServer({ 'GET /api/agent/harnesses': () => ({ status: 500, body: { error: 'agent.json could not be read.' } }) }).fetch })
    const failure = (await refused.harnesses().catch((e: unknown) => e)) as AgentApiError
    expect([failure.reason, failure.message, failure.status]).toEqual(['refused', 'agent.json could not be read.', 500])
  })

  it('finds the server with one quiet question', async () => {
    const there = createAgentClient({ fetch: fakeServer({ 'GET /api/health': () => ({ status: 200, body: { ok: true, name: 'arch3d' } }) }).fetch })
    expect(await there.serverIsThere()).toBe(true)
    // What `npm run dev` answers while no Superglass server is running: empty, and no error in the console.
    const quiet = createAgentClient({ fetch: fakeServer({ 'GET /api/health': () => ({ status: 204 }) }).fetch })
    expect(await quiet.serverIsThere()).toBe(false)
    const other = createAgentClient({ fetch: fakeServer({ 'GET /api/health': () => ({ status: 200, body: { name: 'something else' } }) }).fetch })
    expect(await other.serverIsThere()).toBe(false)
    const none = createAgentClient({ fetch: fakeServer({ 'GET /api/health': () => 'network-error' }).fetch })
    expect(await none.serverIsThere()).toBe(false)
  })

  describe('who ended the wait', () => {
    afterEach(() => vi.useRealTimers())

    it('the question whether a server is there has three answers: no answer where the page stopped waiting, not there where the question ended by itself', async () => {
      vi.useFakeTimers()
      // Nothing answers, and nothing refuses: the page waits four seconds and stops. Nobody said that no server is there.
      const silent = neverAnswers()
      const client = createAgentClient({ fetch: silent.fetch })
      let said: string | null = null
      const waiting = client.serverAnswers().then((answer) => (said = answer))
      await vi.advanceTimersByTimeAsync(3999)
      expect([said, silent.givenUp]).toEqual([null, 0])
      await vi.advanceTimersByTimeAsync(1)
      await waiting
      expect([said, silent.asked, silent.givenUp]).toEqual(['no-answer', ['/api/health'], 1])
      // The one that answers yes or no says no, as before: its other readers know two answers.
      const twoWays = client.serverIsThere()
      await vi.advanceTimersByTimeAsync(4000)
      expect(await twoWays).toBe(false)

      // The connection is refused: at once, and on a computer that takes two seconds to say so.
      const refused = createAgentClient({ fetch: fakeServer({ 'GET /api/health': () => 'network-error' }).fetch })
      expect(await refused.serverAnswers()).toBe('not-there')
      const slow = createAgentClient({ fetch: (() => new Promise<Response>((_resolve, reject) => setTimeout(() => reject(new TypeError('Failed to fetch')), 2100))) as typeof fetch })
      const late = slow.serverAnswers()
      await vi.advanceTimersByTimeAsync(2100)
      expect(await late).toBe('not-there')

      // Something else answers in the server's place: a 404, a page, another program's name, an empty answer.
      const answers = (answer: { status: number; body?: unknown; raw?: string }) => createAgentClient({ fetch: fakeServer({ 'GET /api/health': () => answer }).fetch }).serverAnswers()
      expect(await answers({ status: 404 })).toBe('not-there')
      expect(await answers({ status: 200, raw: '<!doctype html><html></html>' })).toBe('not-there')
      expect(await answers({ status: 200, body: { name: 'something else' } })).toBe('not-there')
      expect(await answers({ status: 204 })).toBe('not-there')
      expect(await answers({ status: 200, body: { ok: true, name: 'arch3d' } })).toBe('there')

      // An answer that began and never ended is no answer either: the page stopped waiting for the rest of it.
      const half = createAgentClient({ fetch: neverAnswers(true).fetch })
      const rest = half.serverAnswers()
      await vi.advanceTimersByTimeAsync(4000)
      expect(await rest).toBe('no-answer')
    })

    it('a request that the page itself gave up on is marked as waited for; one that was refused, or answered by something else, is not', async () => {
      vi.useFakeTimers()
      const failure = (asked: Promise<unknown>): Promise<AgentApiError> => asked.then(() => expect.unreachable('the request was answered') as never, (error: unknown) => error as AgentApiError)
      const silent = createAgentClient({ fetch: neverAnswers().fetch })
      const waited = failure(silent.harnesses())
      await vi.advanceTimersByTimeAsync(20_000)
      expect(await waited).toMatchObject({ reason: 'no-server', waited: true, status: 0 })
      // The same for an answer whose body never came whole.
      const half = failure(createAgentClient({ fetch: neverAnswers(true).fetch }).harnesses())
      await vi.advanceTimersByTimeAsync(20_000)
      expect(await half).toMatchObject({ reason: 'no-server', waited: true })

      const refused = await failure(createAgentClient({ fetch: fakeServer({ 'GET /api/agent/harnesses': () => 'network-error' }).fetch }).harnesses())
      expect(refused).toMatchObject({ reason: 'no-server', waited: false })
      const plain = await failure(createAgentClient({ fetch: fakeServer({}).fetch }).harnesses())
      expect(plain).toMatchObject({ reason: 'no-server', waited: false, status: 404 })
      const page = await failure(createAgentClient({ fetch: fakeServer({ 'GET /api/agent/harnesses': () => ({ status: 200, raw: '<!doctype html><html></html>' }) }).fetch }).harnesses())
      expect(page).toMatchObject({ reason: 'no-server', waited: false })
      const said = await failure(createAgentClient({ fetch: fakeServer({ 'GET /api/agent/harnesses': () => ({ status: 500, body: { error: 'agent.json could not be read.' } }) }).fetch }).harnesses())
      expect(said).toMatchObject({ reason: 'refused', waited: false })
    })
  })

  it('starts a turn with the diagram, the message, the harness and what the person is looking at', async () => {
    const server = fakeServer({ 'POST /api/agent/chats/c1/turns': () => ({ status: 202, body: { chatId: 'c1', turn: 3 } }) })
    const ui = { selection: { shapes: ['n1'], connectors: [] }, shown: null, activeLayer: 'l1', openDiagram: null, viewMode: '2d' as const, focusLayers: [] }
    const started = await createAgentClient({ fetch: server.fetch }).startTurn('c1', { diagram: 'checkout', message: 'Make these red', harness: 'claude', ui })
    expect(started).toEqual({ chatId: 'c1', turn: '3' })
    expect(server.calls[0]).toEqual({ method: 'POST', path: '/api/agent/chats/c1/turns', body: { diagram: 'checkout', message: 'Make these red', harness: 'claude', ui } })
  })

  it('sends the AI factory side of what the person is looking at as it is given', async () => {
    const server = fakeServer({ 'POST /api/agent/chats/c1/turns': () => ({ status: 202, body: { chatId: 'c1', turn: 1 } }) })
    const ui = {
      selection: { shapes: [], connectors: [] },
      shown: null,
      activeLayer: 'l1',
      openDiagram: null,
      viewMode: '3d' as const,
      focusLayers: [],
      appMode: 'factory' as const,
      factoryView: 'story' as const,
      scenario: 's1',
      playing: false,
      time: 375,
      beat: 3,
      run: { status: 'ready' as const, headline: '1 done in 1 h, $2.20' },
      problems: { toFix: 1, hints: 0 },
    }
    await createAgentClient({ fetch: server.fetch }).startTurn('c1', { diagram: 'ticket', message: 'What does the reviewer cost us?', ui })
    expect(server.calls[0].body).toEqual({ diagram: 'ticket', message: 'What does the reviewer cost us?', ui })
  })

  it('reports a turn that is already running, and a harness that is not installed', async () => {
    const busy = createAgentClient({ fetch: fakeServer({ 'POST /api/agent/chats/c1/turns': () => ({ status: 409, body: { error: 'A turn is already running in this chat.' } }) }).fetch })
    expect(((await busy.startTurn('c1', { diagram: 'd', message: 'm' }).catch((e: unknown) => e)) as AgentApiError).reason).toBe('busy')
    const missing = createAgentClient({
      fetch: fakeServer({ 'POST /api/agent/chats/c1/turns': () => ({ status: 409, body: { error: 'Codex CLI is not installed on this machine.', code: 'harness-not-installed' } }) }).fetch,
    })
    const failure = (await missing.startTurn('c1', { diagram: 'd', message: 'm', harness: 'codex' }).catch((e: unknown) => e)) as AgentApiError
    expect([failure.reason, failure.message]).toEqual(['not-installed', 'Codex CLI is not installed on this machine.'])
  })

  describe('a message that the server stops for a file that seems to hold a secret', () => {
    const SAYS = '"ci-db.yml" seems to hold a secret (line 13: a password set to a plain value), so nothing was sent. Send the message again to send it all the same.'
    const HASH = 'a'.repeat(64)
    const turn = { diagram: 'd', message: 'm', folder: '/code/shop', files: ['/code/shop/readme.md', '/code/shop/ci-db.yml'] }
    const stoppedWith = async (body: Record<string, unknown>) => {
      const refusing = createAgentClient({ fetch: fakeServer({ 'POST /api/agent/chats/c1/turns': () => ({ status: 422, body: { error: SAYS, ...body } }) }).fetch })
      return (await refusing.startTurn('c1', turn).catch((e: unknown) => e)) as AgentApiError
    }
    const judgedAs = async (judged: unknown) => (await stoppedWith({ code: 'file-seems-secret', file: 1, judged })).stopped

    it('is an error with the sentence, the code, the place of the file and what the server said of each stopped file', async () => {
      const failure = await stoppedWith({ code: 'file-seems-secret', file: 1, judged: [{ file: 1, bytes: 2048, hash: HASH }] })
      expect(failure).toMatchObject({ reason: 'refused', message: SAYS, status: 422, code: 'file-seems-secret', stopped: { file: 1, judged: [{ file: 1, bytes: 2048, hash: HASH }] } })
    })

    it('for a file that is never sent, carries the place of the file and nothing said of a file', async () => {
      expect((await stoppedWith({ code: 'file-seems-secret', file: 0 })).stopped).toEqual({ file: 0, judged: [] })
    })

    it('reads what the server said entry by entry: one of another form, a second one for one place and every one after as many as a message has files are left out', async () => {
      const good = { file: 1, bytes: 0, hash: HASH }
      const others = [null, 'x', [], { file: '1', bytes: 1, hash: HASH }, { file: -1, bytes: 1, hash: HASH }, { file: 1.5, bytes: 1, hash: HASH }, { file: FILES_A_MESSAGE, bytes: 1, hash: HASH }, { file: 0, bytes: -1, hash: HASH }, { file: 0, bytes: 1.5, hash: HASH }, { file: 0, bytes: 1, hash: HASH.slice(1) }, { file: 0, bytes: 1, hash: HASH.toUpperCase() }, { file: 0, bytes: 1, hash: 'a'.repeat(10_000) }, { file: 0, bytes: 1 }]
      for (const other of others) expect(await judgedAs([other, good])).toEqual({ file: 1, judged: [good] })
      expect(await judgedAs([good, { ...good, bytes: 7 }])).toEqual({ file: 1, judged: [good] })
      const many = Array.from({ length: 10_000 }, (_, at) => ({ file: at % FILES_A_MESSAGE, bytes: at, hash: HASH }))
      expect((await judgedAs(many))?.judged).toEqual(many.slice(0, FILES_A_MESSAGE))
      for (const noList of [undefined, null, 'x', 7, { 0: good }]) expect(await judgedAs(noList)).toEqual({ file: 1, judged: [] })
      // What was said of a file keeps its three keys and no other.
      expect(await judgedAs([{ ...good, more: true }])).toEqual({ file: 1, judged: [good] })
      for (const place of [undefined, '1', -1, 1.5, FILES_A_MESSAGE]) expect((await stoppedWith({ code: 'file-seems-secret', file: place })).stopped).toEqual({ file: null, judged: [] })
    })

    it('an answer of another code carries nothing of a file, whatever keys it has', async () => {
      const failure = await stoppedWith({ code: 'file-outside-folder', file: 1, judged: [{ file: 1, bytes: 2048, hash: HASH }] })
      expect([failure.code, failure.stopped]).toEqual(['file-outside-folder', null])
      expect((await stoppedWith({ file: 1, judged: [{ file: 1, bytes: 2048, hash: HASH }] })).stopped).toBeNull()
    })

    it('a turn that says back what the server said of its files is posted with it as it is, and a turn that says nothing back has no such key', async () => {
      const server = fakeServer({ 'POST /api/agent/chats/c1/turns': () => ({ status: 202, body: { chatId: 'c1', turn: 1 } }) })
      const told = [{ file: 1, bytes: 2048, hash: HASH }]
      await createAgentClient({ fetch: server.fetch }).startTurn('c1', { ...turn, told })
      await createAgentClient({ fetch: server.fetch }).startTurn('c1', turn)
      expect(server.calls.map((call) => call.body)).toEqual([{ ...turn, told }, turn])
    })
  })

  it('stops a turn, and does not mind when none is running', async () => {
    const server = fakeServer({ 'DELETE /api/agent/chats/c1/turn': () => ({ status: 200, body: { stopped: true } }), 'DELETE /api/agent/chats/c2/turn': () => ({ status: 404, body: { error: 'No turn is running in this chat.' } }) })
    const client = createAgentClient({ fetch: server.fetch })
    await expect(client.stopTurn('c1')).resolves.toBeUndefined()
    await expect(client.stopTurn('c2')).resolves.toBeUndefined()
    expect(server.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['DELETE /api/agent/chats/c1/turn', 'DELETE /api/agent/chats/c2/turn'])
  })

  it('reads a chat back for a reloaded tab, and an unknown chat as nothing', async () => {
    const server = fakeServer({
      'GET /api/agent/chats/c1': () => ({
        status: 200,
        body: {
          chatId: 'c1',
          diagram: 'checkout',
          harness: 'claude',
          running: null,
          turns: [{ turn: 1, message: 'Explain this diagram', text: 'It is a checkout.', activity: [{ line: 'Read the diagram', kind: 'read' }], done: true, ok: true }],
        },
      }),
      'GET /api/agent/chats/gone': () => ({ status: 404, body: { error: 'There is no such chat.' } }),
    })
    const client = createAgentClient({ fetch: server.fetch })
    expect(await client.chat('c1')).toEqual({
      chatId: 'c1',
      diagram: 'checkout',
      harness: 'claude',
      running: null,
      turns: [
        {
          turn: '1',
          message: 'Explain this diagram',
          parts: [
            { type: 'activity', line: 'Read the diagram', kind: 'read' },
            { type: 'text', text: 'It is a checkout.' },
          ],
          error: null,
          done: true,
          ok: true,
          stopped: false,
        },
      ],
    })
    expect(await client.chat('gone')).toBeNull()
  })

  it('says which agent remembers a chat by itself, where the server says', async () => {
    const turns = [{ turn: 1, message: 'a', text: 'b', done: true, ok: true }]
    const server = fakeServer({
      'GET /api/agent/chats/held': () => ({ status: 200, body: { chatId: 'held', diagram: 'checkout', harness: 'claude', running: null, remembers: 'claude', turns } }),
      'GET /api/agent/chats/retold': () => ({ status: 200, body: { chatId: 'retold', diagram: 'checkout', harness: 'claude', running: null, remembers: null, turns } }),
    })
    const client = createAgentClient({ fetch: server.fetch })
    expect((await client.chat('held'))?.remembers).toBe('claude')
    // No agent holds it: the field is left out, which every reader takes as null.
    expect((await client.chat('retold'))?.remembers ?? null).toBeNull()
  })

  it('lists the kept chats in the server’s order, and has no list on a server from before chats were kept', async () => {
    const row = { chatId: 'c2', diagram: 'checkout', diagramName: 'Checkout', first: 'Make these red', startedAt: '2026-11-25T10:00:00.000Z', endedAt: '2026-11-25T10:01:00.000Z', turns: 3, harnessName: 'Claude Code', running: false }
    const working = { chatId: 'c1', diagram: 'ticket', diagramName: 'Ticket', first: 'Explain this', startedAt: '2026-11-25T09:00:00.000Z', endedAt: null, turns: 1, harnessName: 'Kiro CLI', running: true }
    const server = fakeServer({ 'GET /api/agent/chats': () => ({ status: 200, body: { chats: [row, working], most: 200, folder: '/home/me/diagrams/.chats' } }) })
    expect(await createAgentClient({ fetch: server.fetch }).chats()).toEqual({ chats: [row, working], most: 200, folder: '/home/me/diagrams/.chats', problem: null })

    // The server of an earlier Superglass answers that it has no such address, in its own JSON.
    const older = fakeServer({ 'GET /api/agent/chats': () => ({ status: 404, body: { error: 'There is no GET /api/agent/chats. See docs/agent.md for the endpoints.' } }) })
    expect(await createAgentClient({ fetch: older.fetch }).chats()).toBeNull()
    // Nothing answers: that is no "no list", it is no server.
    const down = createAgentClient({ fetch: fakeServer({ 'GET /api/agent/chats': () => 'network-error' }).fetch })
    expect(((await down.chats().catch((e: unknown) => e)) as AgentApiError).reason).toBe('no-server')
  })

  it('has the server forget every chat and says how many went; 0 where nobody answers', async () => {
    const server = fakeServer({ 'DELETE /api/agent/chats': () => ({ status: 200, body: { deleted: 4 } }) })
    expect(await createAgentClient({ fetch: server.fetch }).forgetChats()).toBe(4)
    expect(server.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['DELETE /api/agent/chats'])
    expect(await createAgentClient({ fetch: fakeServer({}).fetch }).forgetChats()).toBe(0)
    expect(await createAgentClient({ fetch: fakeServer({ 'DELETE /api/agent/chats': () => 'network-error' }).fetch }).forgetChats()).toBe(0)
    expect(await createAgentClient({ fetch: fakeServer({ 'DELETE /api/agent/chats': () => ({ status: 200, body: { deleted: 'many' } }) }).fetch }).forgetChats()).toBe(0)
  })

  it('follows the event stream: text in pieces, activity, an error, the end, and the stream itself', () => {
    const streams: FakeStream[] = []
    const client = createAgentClient({
      eventSource: (url) => {
        const stream = new FakeStream(url)
        streams.push(stream)
        return stream
      },
    })
    const events: AgentEvent[] = []
    const signals: AgentStreamSignal[] = []
    const end = client.events('c 1', (e) => events.push(e), (s) => signals.push(s))
    const stream = streams[0]
    expect(stream.url).toBe('/api/agent/chats/c%201/events')

    stream.open()
    stream.emit('hello', { chatId: 'c 1', running: 2 })
    stream.emit('text', { turn: 2, delta: 'Looking at ' })
    stream.emit('text', { turn: 2, delta: 'the diagram.', seq: 2 })
    stream.emit('activity', { turn: 2, line: 'Added 3 shapes and 2 connectors', kind: 'add' })
    stream.emit('error', { turn: 2, message: 'The login has expired.' })
    stream.emit('done', { turn: 2, ok: false })
    stream.emit('done', { turn: 3, ok: false, stopped: true })
    // Not ours to show: no turn, no words, not JSON.
    stream.emit('text', { delta: 'orphan' })
    stream.emit('activity', { turn: 2, line: '   ' })

    expect(events).toEqual([
      { type: 'text', turn: '2', delta: 'Looking at ' },
      { type: 'text', turn: '2', delta: 'the diagram.', seq: 2 },
      { type: 'activity', turn: '2', line: 'Added 3 shapes and 2 connectors', kind: 'add' },
      { type: 'error', turn: '2', message: 'The login has expired.' },
      { type: 'done', turn: '2', ok: false, stopped: false },
      { type: 'done', turn: '3', ok: false, stopped: true },
    ])
    expect(signals).toEqual([{ type: 'open' }, { type: 'hello', running: '2', turns: null }])

    // A dropped connection: the browser's own `error`, without data. Still connecting: it will come back.
    stream.readyState = 0
    stream.emit('error')
    expect(signals).toHaveLength(2)
    // Given up on: the client is told, once.
    stream.readyState = 2
    stream.emit('error')
    expect(signals[2]).toEqual({ type: 'closed' })

    end()
    expect(stream.closed).toBe(true)
    stream.emit('text', { turn: 2, delta: 'after the end' })
    expect(events).toHaveLength(6)
  })
})

/** The marks that turn the direction of what follows them, by their numbers: nobody sees them in a line of code. */
const DIRECTION_MARKS = [0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069].map((code) => String.fromCodePoint(code))

/** Names that hold no such mark; by their letters' numbers where the letters run from the right: Hebrew, Arabic, then Chinese, and two signs joined into one by U+200D. */
const HONEST_NAMES = [
  'Claude Code',
  'Zoë’s agent',
  String.fromCodePoint(0x5e1, 0x5d5, 0x5db, 0x5df, 0x20, 0x5e9, 0x5dc, 0x5d9),
  String.fromCodePoint(0x648, 0x643, 0x64a, 0x644),
  String.fromCodePoint(0x667a, 0x80fd, 0x4f53),
  `${String.fromCodePoint(0x1f469, 0x200d, 0x1f4bb)} Pair`,
]

describe('reading what the server sends', () => {
  it('keeps only harnesses with an id, once each, and survives nonsense', () => {
    expect(parseHarnessList(null)).toEqual({ default: '', harnesses: [] })
    // A server that takes a turn about a tutorial says so; any other word of it is not that.
    expect(parseHarnessList({ harnesses: [], tutorials: true })).toEqual({ default: '', harnesses: [], tutorials: true })
    expect(parseHarnessList({ harnesses: [], tutorials: 'yes' })).toEqual({ default: '', harnesses: [] })
    // A server that keeps chats says so the same way.
    expect(parseHarnessList({ harnesses: [], keepsChats: true })).toEqual({ default: '', harnesses: [], keepsChats: true })
    expect(parseHarnessList({ harnesses: [], keepsChats: 1 })).toEqual({ default: '', harnesses: [] })
    const list = parseHarnessList({ default: 'nope', harnesses: [{ id: 'a', installed: 'yes' }, { name: 'no id' }, 7, { id: 'b', name: 'B', installed: true }, { id: 'a', name: 'again' }] })
    // The default the server named is not on the list: the first installed one stands in.
    expect(list).toEqual({ default: 'b', harnesses: [{ id: 'b', name: 'B', installed: true }, { id: 'a', name: 'a', installed: false }] })
  })

  it('keeps whether an agent is started in a folder only where the server said true or false', () => {
    const sent = [
      { id: 'yes', installed: true, inFolder: true },
      { id: 'no', installed: true, inFolder: false },
      { id: 'silent', installed: true },
      { id: 'text', installed: true, inFolder: 'true' },
      { id: 'number', installed: true, inFolder: 0 },
    ]
    expect(parseHarnessList({ harnesses: sent }).harnesses).toEqual([
      { id: 'yes', name: 'yes', installed: true, inFolder: true },
      { id: 'no', name: 'no', installed: true, inFolder: false },
      { id: 'silent', name: 'silent', installed: true },
      { id: 'text', name: 'text', installed: true },
      { id: 'number', name: 'number', installed: true },
    ])
  })

  it('takes of what the server says of setting an agent up the two lines to run in a terminal, and nothing else of it', () => {
    const how = { install: 'fetch-agent --get faraway', login: 'faraway hello', key: 'export FARAWAY_KEY=<your key>' }
    const sent = [
      { id: 'near', installed: true },
      { id: 'far', name: 'Far agent', installed: false, how, signIn: 'login', untested: true },
      { id: 'broken', installed: false, how: { install: 'faraway hello\nfaraway bye' } },
      { id: 'odd', installed: false, how: 'fetch-agent --get faraway' },
    ]
    expect(parseHarnessList({ harnesses: sent }).harnesses).toEqual([
      { id: 'near', name: 'near', installed: true },
      { id: 'far', name: 'Far agent', installed: false, terminalLines: { install: 'fetch-agent --get faraway', login: 'faraway hello' } },
      { id: 'broken', name: 'broken', installed: false },
      { id: 'odd', name: 'odd', installed: false },
    ])
  })

  it('takes each mark of direction out of an agent\'s name and note, and out of the names of its models and efforts', () => {
    for (const mark of DIRECTION_MARKS) {
      const sent = { id: 'zed', name: `Zed${mark}`, installed: true, note: `A note ${mark}that turns.`, models: [{ id: 'm', name: `${mark}Careful` }], efforts: [{ id: 'e', name: `Hi${mark}gh` }] }
      const read = { id: 'zed', name: 'Zed', installed: true, note: 'A note that turns.', models: [{ id: 'm', name: 'Careful' }], efforts: [{ id: 'e', name: 'High' }] }
      expect(parseHarnessList({ harnesses: [sent] }).harnesses, `U+${mark.codePointAt(0)!.toString(16)}`).toEqual([read])
    }
    // Nothing but marks is no name and no note: the id stands for the name, as where the server sent none.
    const marks = DIRECTION_MARKS.join('')
    expect(parseHarnessList({ harnesses: [{ id: 'zed', name: marks, installed: true, note: marks, models: [{ id: 'm', name: marks }] }] }).harnesses).toEqual([{ id: 'zed', name: 'zed', installed: true, models: [{ id: 'm', name: 'm' }] }])
  })

  it('reads an honest name and note to the letter, in whatever script they are written', () => {
    for (const name of HONEST_NAMES) {
      const agent = { id: 'one', name, installed: true, note: name, models: [{ id: 'm', name }] }
      expect(parseHarnessList({ harnesses: [agent] }).harnesses, name).toEqual([agent])
    }
  })

  it('reads events tolerantly', () => {
    expect(parseAgentEvent('text', { turn: 't-1', delta: 'x' })).toEqual({ type: 'text', turn: 't-1', delta: 'x' })
    expect(parseAgentEvent('text', { turn: 1, delta: '' })).toBeNull()
    expect(parseAgentEvent('activity', { turn: 1, line: ' Read the diagram ' })).toEqual({ type: 'activity', turn: '1', line: 'Read the diagram', kind: 'other' })
    expect(parseAgentEvent('error', { turn: 1 })).toEqual({ type: 'error', turn: '1', message: 'The agent ran into a problem.' })
    expect(parseAgentEvent('done', { turn: 1, ok: true })).toEqual({ type: 'done', turn: '1', ok: true, stopped: false })
    expect(parseAgentEvent('change', { turn: 1 })).toBeNull()
    expect(parseAgentEvent('text', 'not an object')).toBeNull()
  })

  it('reads a chat whose turns keep their order, and knows which turn is running', () => {
    const record = parseChatRecord('c9', {
      turns: [
        { turn: 1, message: 'a', items: [{ type: 'text', text: 'First ' }, { type: 'activity', line: 'Moved 2 shapes', kind: 'change' }, { type: 'text', text: 'then.' }], done: true, ok: true },
        { turn: 2, message: 'b', text: 'half an ans', activity: ['Read the diagram'], done: false },
      ],
    })
    expect(record.chatId).toBe('c9')
    expect(record.running).toBe('2')
    expect(record.turns[0].parts.map((p) => p.type)).toEqual(['text', 'activity', 'text'])
    expect(record.turns[1]).toMatchObject({ done: false, ok: false, parts: [{ type: 'activity', line: 'Read the diagram', kind: 'other' }, { type: 'text', text: 'half an ans' }] })
    // A turn that failed, with the reason as the server words it.
    const failed = parseChatRecord('c9', { running: null, turns: [{ turn: 1, message: 'a', error: { message: 'It crashed.' }, done: true, ok: false }] })
    expect(failed.turns[0]).toMatchObject({ error: 'It crashed.', done: true, ok: false, stopped: false })
    expect(failed.running).toBeNull()
  })

  it('reads the list of kept chats tolerantly: a row needs a chat and a diagram, once each, and nonsense is an empty list', () => {
    expect(parseChatList(null)).toEqual({ chats: [], most: 0, folder: '', problem: null })
    const list = parseChatList({
      chats: [{ chatId: 'a', diagram: 'd1' }, { chatId: 'no-diagram' }, { diagram: 'no-chat' }, 7, { chatId: 'a', diagram: 'd2', first: 'again' }, { chatId: 'b', diagram: 'd1', turns: -2, running: 'yes', endedAt: 7 }],
      most: 'many',
      problem: 'The folder “.chats” of the workspace could not be written: no room.',
    })
    const bare = { diagramName: 'd1', first: '', startedAt: '', endedAt: null, turns: 0, harnessName: '', running: false }
    // The diagram's id stands in for a name the server did not give, and a server that does not say how many it keeps keeps the ones it lists.
    expect(list).toEqual({ chats: [{ chatId: 'a', diagram: 'd1', ...bare }, { chatId: 'b', diagram: 'd1', ...bare }], most: 2, folder: '', problem: 'The folder “.chats” of the workspace could not be written: no room.' })
  })
})

describe('the pictures of a message, as the server says them', () => {
  afterEach(() => vi.useRealTimers())

  it('the list says that the server takes pictures, and an agent\'s own sentence about them, each read tolerantly', () => {
    expect(parseHarnessList({ harnesses: [], pictures: true })).toEqual({ default: '', harnesses: [], pictures: true })
    expect(parseHarnessList({ harnesses: [], pictures: 1 })).toEqual({ default: '', harnesses: [] })
    const note = 'Kiro CLI may answer without seeing a picture: nobody has tried it, and the chat cannot show whether it looked.'
    const read = parseHarnessList({ default: 'kiro', harnesses: [{ id: 'kiro', name: 'Kiro CLI', installed: true, pictureNote: note }, { id: 'mine', installed: true, pictureNote: 7 }] })
    expect(read.harnesses).toEqual([
      { id: 'kiro', name: 'Kiro CLI', installed: true, pictureNote: note },
      { id: 'mine', name: 'mine', installed: true },
    ])
  })

  it('a turn\'s cards are read cut: three at the most, a kind of the table, a whole number of bytes; a turn with none has no such key', () => {
    const pictures = [{ type: 'image/png', bytes: 68, path: '/tmp/superglass-chats-x/c1/picture-1-1.png' }, { type: 'image/svg+xml', bytes: 5 }, { type: 'image/gif', bytes: 1.5 }, { type: 'image/jpeg', bytes: 9 }, { type: 'image/webp', bytes: 10 }, { type: 'image/webp', bytes: 11 }]
    const record = parseChatRecord('c1', { turns: [{ turn: 1, message: 'a', done: true, ok: true, pictures }, { turn: 2, message: 'b', done: true, ok: true }, { turn: 3, message: 'c', done: true, ok: true, pictures: 'two' }] })
    expect(record.turns[0].pictures).toEqual([
      { type: 'image/png', bytes: 68 },
      { type: 'image/jpeg', bytes: 9 },
      { type: 'image/webp', bytes: 10 },
    ])
    expect(Object.keys(record.turns[1])).not.toContain('pictures')
    expect(Object.keys(record.turns[2])).not.toContain('pictures')
  })

  it('the names of a turn\'s files are read as the text of a stranger: the last part of a path, texts alone, eight at the most; a turn with none has no such key', () => {
    const many = Array.from({ length: 1000 }, (_, n) => `file-${n}.md`)
    const turns = [
      { turn: 1, message: 'a', done: true, ok: true, fileNames: ['/Users/you/code/shop/notes.md', '<b>bold.md', 7, 'C:\\shop\\page.html'] },
      { turn: 2, message: 'b', done: true, ok: true, fileNames: many },
      { turn: 3, message: 'c', done: true, ok: true },
      { turn: 4, message: 'd', done: true, ok: true, fileNames: 'notes.md' },
    ]
    const record = parseChatRecord('c1', { turns })
    expect(record.turns[0].fileNames).toEqual(['notes.md', '<b>bold.md', 'page.html'])
    expect(record.turns[1].fileNames).toEqual(many.slice(0, 8))
    expect(Object.keys(record.turns[2])).not.toContain('fileNames')
    expect(Object.keys(record.turns[3])).not.toContain('fileNames')
  })

  it('asks the address for a message\'s pictures and answers the bytes of each, or that it is gone; null where the server has none to give', async () => {
    const server = fakeServer({
      'GET /api/agent/chats/c1/pictures?turn=3': () => ({ status: 200, body: { chatId: 'c1', turn: 3, count: 2, pictures: [{ n: 1, type: 'image/png', bytes: 3, data: 'AQID' }, { n: 2, type: 'image/jpeg', bytes: 9, gone: true }] } }),
      'GET /api/agent/chats/c1/pictures?turn=9': () => ({ status: 404, body: { error: 'This chat has no pictures with its turn 9.' } }),
      'GET /api/agent/chats/c1/pictures?turn=4': () => ({ status: 200, body: { pictures: 'none' } }),
      'GET /api/agent/chats/c1/pictures?turn=5': () => 'network-error',
    })
    const client = createAgentClient({ fetch: server.fetch })
    expect(await client.pictures('c1', '3')).toEqual([
      { n: 1, bytes: new Uint8Array([1, 2, 3]) },
      { n: 2, bytes: null },
    ])
    expect(await client.pictures('c1', '9')).toBeNull()
    expect(await client.pictures('c1', '4')).toBeNull()
    expect(await client.pictures('c1', '5')).toBeNull()
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual(['3', '9', '4', '5'].map((turn) => `GET /api/agent/chats/c1/pictures?turn=${turn}`))
  })

  it('a turn is given 20 s before it is given up, and 20 s more for each picture it carries', async () => {
    vi.useFakeTimers()
    const givenUp: string[] = []
    const never = ((input: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          givenUp.push(String(input))
          reject(new DOMException('The request was given up.', 'AbortError'))
        })
      })) as typeof fetch
    const client = createAgentClient({ fetch: never })
    const plain = client.startTurn('plain', { diagram: 'checkout', message: 'hello' }).catch((error: unknown) => error)
    const withTwo = client.startTurn('two', { diagram: 'checkout', message: 'hello', pictures: ['data:image/png;base64,AAAA', 'data:image/png;base64,BBBB'] }).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(givenUp).toEqual(['/api/agent/chats/plain/turns'])
    await vi.advanceTimersByTimeAsync(39_999)
    expect(givenUp).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(givenUp).toEqual(['/api/agent/chats/plain/turns', '/api/agent/chats/two/turns'])
    expect([await plain, await withTwo].every((error) => error instanceof AgentApiError)).toBe(true)
  })
})

describe('asking the server for the computer\'s folder dialog', () => {
  const DIALOG = 'POST /api/agent/folder-dialog'
  const answered = (body: unknown) => createAgentClient({ fetch: fakeServer({ [DIALOG]: () => ({ status: 200, body }) }).fetch }).chooseFolder()

  it('posts nothing but the asking, and reads the folder that was chosen', async () => {
    const server = fakeServer({ [DIALOG]: () => ({ status: 200, body: { dialog: 'chosen', folder: '/Users/you/code/shop' } }) })
    expect(await createAgentClient({ fetch: server.fetch }).chooseFolder()).toEqual({ dialog: 'chosen', folder: '/Users/you/code/shop' })
    expect(server.calls).toEqual([{ method: 'POST', path: '/api/agent/folder-dialog', body: undefined }])
  })

  it('reads a dialog that was closed, and takes what is no answer of the three for no dialog', async () => {
    expect(await answered({ dialog: 'closed' })).toEqual({ dialog: 'closed' })
    expect(await answered({ dialog: 'none' })).toEqual({ dialog: 'none' })
    expect(await answered({ dialog: 'chosen' })).toEqual({ dialog: 'none' })
    expect(await answered({ dialog: 'chosen', folder: 7 })).toEqual({ dialog: 'none' })
    expect(await answered({})).toEqual({ dialog: 'none' })
    expect(parseFolderDialog(null)).toEqual({ dialog: 'none' })
  })

  it('takes a server of before the dialog for a computer with no dialog', async () => {
    const older = fakeServer({ [DIALOG]: () => ({ status: 404, body: { error: 'There is no POST /api/agent/folder-dialog. See docs/agent.md for the endpoints.' } }) })
    expect(await createAgentClient({ fetch: older.fetch }).chooseFolder()).toEqual({ dialog: 'none' })
  })

  it('throws the server\'s own sentence where a dialog is open already, and "no server" where nothing answers', async () => {
    const open = 'A folder dialog is open on this computer already. Choose a folder there, or close it, then ask again.'
    const busy = createAgentClient({ fetch: fakeServer({ [DIALOG]: () => ({ status: 409, body: { error: open, code: 'folder-dialog-open' } }) }).fetch })
    expect(await busy.chooseFolder().catch((e: unknown) => e)).toMatchObject({ reason: 'busy', message: open })
    const down = createAgentClient({ fetch: fakeServer({ [DIALOG]: () => 'network-error' }).fetch })
    expect(await down.chooseFolder().catch((e: unknown) => e)).toMatchObject({ reason: 'no-server' })
  })

  it('waits for the dialog five and a half minutes, longer than the server lets one stand open', async () => {
    vi.useFakeTimers()
    let givenUp = false
    const never = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          givenUp = true
          reject(new Error('aborted'))
        })
      })) as typeof fetch
    const waiting = createAgentClient({ fetch: never })
      .chooseFolder()
      .catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 29_999)
    expect(givenUp).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(givenUp).toBe(true)
    expect(await waiting).toMatchObject({ reason: 'no-server' })
  })
})

describe('asking the server where files lie under a folder', () => {
  const PLACES = 'POST /api/agent/file-places'
  const FOLDER = '/Users/you/code/shop'
  const page = { name: 'index.html', size: 1204, modified: 1_700_000_000_123 }
  const photo = { name: 'photo.png', size: 88_000, modified: 1_700_000_000_456 }
  const client = (answer: { status: number; body?: unknown } | 'network-error') => {
    const server = fakeServer({ [PLACES]: () => answer })
    return { server, asked: createAgentClient({ fetch: server.fetch }) }
  }

  it('the list says that the server takes files with a message, read tolerantly', () => {
    expect(parseHarnessList({ harnesses: [], files: true })).toEqual({ default: '', harnesses: [], files: true })
    expect(parseHarnessList({ harnesses: [], files: 'yes' })).toEqual({ default: '', harnesses: [] })
  })

  it('posts the folder and each file by name, size and time, and reads a place for each in the order asked', async () => {
    const { server, asked } = client({ status: 200, body: { files: [{ place: 'site/index.html' }, { place: null, look: 'whole' }] } })
    expect(await asked.filePlaces(FOLDER, [page, photo])).toEqual({ search: 'done', files: [{ place: 'site/index.html' }, { place: null, whole: true }] })
    expect(server.calls).toEqual([{ method: 'POST', path: '/api/agent/file-places', body: { folder: FOLDER, files: [page, photo] } }])
  })

  it('names the agent only where one is chosen', async () => {
    const { server, asked } = client({ status: 200, body: { files: [] } })
    await asked.filePlaces(FOLDER, [page], 'claude-code')
    expect(server.calls[0].body).toEqual({ folder: FOLDER, files: [page], harness: 'claude-code' })
  })

  it('takes what is neither a place nor a plain "not found in the whole folder" for not found in a part of it', () => {
    const part = { place: null, whole: false }
    expect(parseFilePlaces({ files: [{ place: null, look: 'part' }, { place: null }, { place: 7 }, { place: '' }, { look: 'whole' }, 'site/index.html', null] }, 7)).toEqual(Array.from({ length: 7 }, () => part))
    expect(parseFilePlaces({ files: [{ place: 'a.txt' }] }, 2)).toEqual([{ place: 'a.txt' }, part])
    expect(parseFilePlaces({ files: [{ place: 'a.txt' }, { place: 'b.txt' }] }, 1)).toEqual([{ place: 'a.txt' }])
    expect(parseFilePlaces(null, 1)).toEqual([part])
    expect(parseFilePlaces({ files: 'a.txt' }, 1)).toEqual([part])
  })

  describe('a place is taken only where it is a path down from the folder', () => {
    const part = { place: null, whole: false }
    const read = (place: string) => parseFilePlaces({ files: [{ place }] }, 1)[0]

    it.each([
      ['a name alone', 'index.html'],
      ['folders down, parted as on a Mac or Linux', 'site/pages/index.html'],
      ['folders down, parted as on Windows', 'site\\pages\\index.html'],
      ['names that begin or end with dots', '...hidden/a..b/c...txt'],
      ['a name that begins with a dot', '.config/.htaccess'],
      ['a blank and an accent in either spelling', 'my site/caf\u00e9/cafe\u0301.txt'],
      ['a joined emoji', 'photos/\u{1f468}\u200d\u{1f469}\u200d\u{1f467}\ufe0f.png'],
      ['the longest path that the page sends', 'x'.repeat(MOST_FOLDER)],
    ])('takes %s', (_what, place) => {
      expect(read(place)).toEqual({ place })
    })

    it.each([
      ['a step up at the head', '../secret.txt'],
      ['a step up on the way', 'site/../../secret.txt'],
      ['a step up at the end', 'site/..'],
      ['a step up alone', '..'],
      ['a step up between backslashes', 'site\\..\\..\\secret.txt'],
      ['a dot for a folder in front', './index.html'],
      ['a dot for a folder between two folders', 'site/./pages/index.html'],
      ['a dot for a folder at the end', 'site/.'],
      ['a dot alone', '.'],
      ['a dot for a folder between backslashes', 'site\\.\\index.html'],
      ['a dot for a folder in front of a backslash', '.\\index.html'],
      ['a whole path', '/etc/passwd'],
      ['a whole path of Windows', 'C:\\Users\\you\\secret.txt'],
      ['a drive with a slash', 'c:/Users/you/secret.txt'],
      ['a drive alone', 'C:secret.txt'],
      ['a backslash at the head', '\\secret.txt'],
      ['a share of another computer', '\\\\server\\share\\secret.txt'],
      ['a mark that a terminal obeys', 'esc\u001b[31mred/under.html'],
      ['a break of the line', 'site\nindex.html'],
      ['a tab', 'site\tindex.html'],
      ['a NUL', 'site\u0000index.html'],
      ['a DEL', 'site\u007findex.html'],
      ['a control of the second set', 'site\u0085index.html'],
      ['a separator of lines', 'site\u2028index.html'],
      ['a mark that turns the direction', 'site/\u202elmth.xedni'],
      ['an isolate', 'site/\u2066index.html'],
      ['a space of no width', 'site/in\u200bdex.html'],
      ['a soft hyphen', 'site/in\u00addex.html'],
      ['a tag', 'site/index\u{e0041}.html'],
      ['one more than the longest path', 'x'.repeat(MOST_FOLDER + 1)],
      ['100,000 letters', 'x'.repeat(100_000)],
    ])('takes %s for not found in a part of the folder', (_what, place) => {
      expect(read(place)).toEqual(part)
    })

    it('asks each place by itself: one that is not taken leaves the others as they are', () => {
      expect(parseFilePlaces({ files: [{ place: 'a.txt' }, { place: '../b.txt' }, { place: null, look: 'whole' }, { place: 'c/d.txt' }] }, 4)).toEqual([{ place: 'a.txt' }, part, { place: null, whole: true }, { place: 'c/d.txt' }])
      // Asked twice over: the answer does not hang on what an earlier place left behind in a pattern.
      expect([read('site/\u202ex'), read('site/x'), read('site/\u202ex'), read('site/x')]).toEqual([part, { place: 'site/x' }, part, { place: 'site/x' }])
    })
  })

  it('says of a server of before the search that it has none, and throws nothing', async () => {
    const { asked } = client({ status: 404, body: { error: 'There is no POST /api/agent/file-places. See docs/agent.md for the endpoints.' } })
    expect(await asked.filePlaces(FOLDER, [page])).toEqual({ search: 'none' })
  })

  it('throws the server\'s own sentence with its code where the folder is refused, and as busy where another search runs', async () => {
    const wide = `"${FOLDER}" is your home folder. Choose the folder of one project.`
    const refused = client({ status: 403, body: { error: wide, code: 'folder-too-wide' } }).asked
    expect(await refused.filePlaces(FOLDER, [page]).catch((e: unknown) => e)).toMatchObject({ reason: 'refused', message: wide, code: 'folder-too-wide', status: 403 })
    const runs = 'Another search for files is running. Ask again when it has ended.'
    const busy = client({ status: 409, body: { error: runs, code: 'file-places-busy' } }).asked
    expect(await busy.filePlaces(FOLDER, [page]).catch((e: unknown) => e)).toMatchObject({ reason: 'busy', message: runs, code: null })
    expect(await client('network-error').asked.filePlaces(FOLDER, [page]).catch((e: unknown) => e)).toMatchObject({ reason: 'no-server' })
  })
})

describe('how a turn began, as the stream says it', () => {
  it('is an event where the word is one of the few, to the letter', () => {
    for (const chat of ['remembered', 'told', 'new']) expect(parseAgentEvent('began', { turn: 3, seq: 1, chat })).toEqual({ type: 'began', turn: '3', chat, seq: 1 })
  })

  it('is no event for anything else in the place of the word', () => {
    const long = String.fromCodePoint(116).repeat(10_000)
    // "told" inside a tag, made from its code points.
    const markup = String.fromCodePoint(60, 98, 62, 116, 111, 108, 100, 60, 47, 98, 62)
    for (const chat of ['Told', 'told ', 'again', '', 7, null, undefined, true, ['told'], { chat: 'told' }, long, markup]) expect(parseAgentEvent('began', { turn: 3, seq: 1, chat })).toBeNull()
  })

  it('is read from the list as a word of the server that sends it', () => {
    const list = { default: 'claude', harnesses: [{ id: 'claude', name: 'Claude Code', installed: true }] }
    expect(parseHarnessList({ ...list, began: true }).began).toBe(true)
    expect(parseHarnessList({ ...list, began: 'true' })).not.toHaveProperty('began')
    expect(parseHarnessList(list)).not.toHaveProperty('began')
  })
})

describe('whether the server tries an agent, as its list says it', () => {
  it('is read where the word is true itself and nowhere else', () => {
    const list = { default: 'claude', harnesses: [{ id: 'claude', name: 'Claude Code', installed: true }] }
    expect(parseHarnessList({ ...list, trial: true }).trial).toBe(true)
    for (const word of [1, 'true', { trial: true }, false, null]) expect(parseHarnessList({ ...list, trial: word })).not.toHaveProperty('trial')
    expect(parseHarnessList(list)).not.toHaveProperty('trial')
  })

  it('is read beside words of a later server that the page does not know, and the rest of the list as without them', () => {
    const list = { default: 'claude', harnesses: [{ id: 'claude', name: 'Claude Code', installed: true }] }
    expect(parseHarnessList({ ...list, trial: true, later: { word: true }, trials: 3 })).toEqual({ ...parseHarnessList(list), trial: true })
  })
})
