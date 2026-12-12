import { expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { openApp, sideTab } from '../helpers.ts'

/*
 * What the browser cases of talking to the agent stand on, all made for these cases alone: NO REAL SPEECH
 * SERVICE, NO MODEL AND NO REAL AGENT. A Superglass server stood in for by routes (the browser tests run on the
 * development server and start none): a workspace, ONE agent that answers every message in one sentence, and
 * a recogniser that "writes down" what a test told it. A microphone made in the page: a tone that sounds for
 * as long as a test says. And the guard of the hard rule: the browser's own SpeechRecognition is replaced by a
 * scripted class before the page loads, so that no case can ever start the real one.
 *
 * The workspace and the chat are stood in for as e2e/agent-chats.spec.ts does (its stand-in is that file's own:
 * one helper for both is not written yet).
 *
 * The cases of a picture pasted into the chat (e2e/agent-pictures.spec.ts) stand on it too, by options alone: left
 * out, each is what the helper did before them, and a case that names none sees nothing of them.
 */

const DIAGRAM = { id: 'ticket-line', name: 'Ticket to merged pull request' }
const AGENT = { id: 'stand-in', name: 'Stand-in agent' }

const RECOGNISER_SAYS = 'Hello from the stand-in recogniser.'
export const answerTo = (message: string): string => `The stand-in agent read “${message}”.`

export interface StandIn {
  /** Whether a Whisper program answers behind the server, on the person's own machine: what `GET /api/voice` says. */
  answers: boolean
  /** What the recogniser writes down for the next stretches, in order; after them its own sentence. */
  next: string[]
  /** How long the recogniser takes over a stretch, in milliseconds. */
  slowMs: number
  /** Every stretch handed over (its bytes), and every message sent to the agent. */
  stretches: number[]
  asked: string[]
  /** Every body posted to a chat's turns, as it came. */
  turns: Record<string, unknown>[]
  /** While true the address that gives a message's pictures back keeps its answer; `letPictures` gives what waited, and what is asked after it. */
  holdsPictures: boolean
  letPictures(): void
  /** While true a turn that is posted ends stopped, as one the person stopped. */
  stops: boolean
  /** While true the list of chats names the chats kept here; left as it is, it names none. */
  listsChats: boolean
}

/** What a case lays into the server's answers: left out, each answer is what it was. */
export interface StandInMore {
  /** Into the answer of the list of agents: `{ pictures: true }` is a server that takes pictures with a message. */
  list?: Record<string, unknown>
  /** Into that list's one agent: `{ pictureNote: '…' }`. */
  agent?: Record<string, unknown>
}

interface KeptChat {
  diagram: string
  turns: { turn: number; message: string; pictures?: string[]; stopped?: boolean }[]
}

/** A picture's card as a chat's record says it, read off the data address the page posted: its kind and how many bytes it has. */
function cardOf(address: string): { type: string; bytes: number } {
  const [head, payload = ''] = address.split(',')
  return { type: head.slice('data:'.length).split(';')[0], bytes: Buffer.from(payload, 'base64').length }
}

/** A chat's stream as the server sends it: what it holds, then each turn's words and its end. */
function streamOf(chat: KeptChat | undefined, chatId: string): string {
  const events = [`event: hello\ndata: ${JSON.stringify({ chatId, running: null, turns: chat?.turns.length ?? 0 })}\n\n`]
  for (const { turn, message, stopped } of chat?.turns ?? []) {
    events.push(`event: text\ndata: ${JSON.stringify({ turn, seq: 1, delta: answerTo(message) })}\n\n`)
    events.push(`event: done\ndata: ${JSON.stringify(stopped ? { turn, seq: 2, ok: false, stopped: true } : { turn, seq: 2, ok: true })}\n\n`)
  }
  return events.join('')
}

/** Stands in for a Superglass server on every address under /api. */
export async function standInServer(page: Page, more: StandInMore = {}): Promise<StandIn> {
  // Who asked for a message's pictures while they are held: each is answered when a case lets them go.
  let waiting: (() => void)[] = []
  const server: StandIn = {
    answers: true,
    next: [],
    slowMs: 0,
    stretches: [],
    asked: [],
    turns: [],
    holdsPictures: false,
    letPictures: () => {
      server.holdsPictures = false
      for (const answer of waiting.splice(0)) answer()
    },
    stops: false,
    listsChats: false,
  }
  const diagrams = new Map<string, { document: unknown; revision: number }>()
  const chats = new Map<string, KeptChat>()

  /** A message's pictures as the server gives them back: each one's place, its card and its bytes. */
  const picturesAsked = async (route: Route, chatId: string, chat: KeptChat | undefined): Promise<void> => {
    const turn = Number(new URL(route.request().url()).searchParams.get('turn'))
    const pictures = chat?.turns.find((one) => one.turn === turn)?.pictures ?? []
    if (pictures.length === 0) return route.fulfill({ status: 404, json: { error: `This chat has no pictures with its turn ${turn}.` } })
    if (server.holdsPictures) await new Promise<void>((answer) => waiting.push(answer))
    return route.fulfill({ json: { chatId, turn, count: pictures.length, pictures: pictures.map((address, at) => ({ n: at + 1, ...cardOf(address), data: address.split(',')[1] ?? '' })) } })
  }

  const diagramAsked = (route: Route, id: string, rest: string): Promise<void> | void => {
    const held = diagrams.get(id)
    const method = route.request().method()
    if (!held) return route.fulfill({ status: 404, json: { error: `There is no diagram called "${id}" in the workspace.` } })
    // The diagram's own stream says nothing here: it stays open, as a quiet server's does.
    if (rest === '/events') return
    if (method === 'PUT' && rest === '') {
      held.document = route.request().postDataJSON()
      held.revision += 1
      return route.fulfill({ json: { id, revision: held.revision } })
    }
    if (method === 'PUT') return route.fulfill({ json: { ok: true } })
    return route.fulfill({ json: { id, name: DIAGRAM.name, document: held.document, revision: held.revision } })
  }

  const chatAsked = (route: Route, chatId: string, rest: string): Promise<void> => {
    const method = route.request().method()
    const chat = chats.get(chatId)
    if (rest === '/turns' && method === 'POST') {
      const posted = route.request().postDataJSON() as Record<string, unknown> & { message: string; diagram: string }
      const { message, diagram } = posted
      const kept = chat ?? { diagram, turns: [] }
      const pictures = Array.isArray(posted.pictures) ? posted.pictures.filter((one): one is string => typeof one === 'string') : []
      kept.turns.push({ turn: kept.turns.length + 1, message, ...(pictures.length > 0 ? { pictures } : {}), ...(server.stops ? { stopped: true } : {}) })
      chats.set(chatId, kept)
      server.asked.push(message)
      server.turns.push(posted)
      return route.fulfill({ status: 202, json: { chatId, turn: kept.turns.length } })
    }
    if (rest === '/events') return route.fulfill({ contentType: 'text/event-stream', body: streamOf(chat, chatId) })
    if (rest === '/turn' && method === 'DELETE') return route.fulfill({ json: { chatId, turn: null, stopped: false } })
    if (rest === '/pictures' && method === 'GET') return picturesAsked(route, chatId, chat)
    if (rest !== '' || method !== 'GET' || !chat) return route.fulfill({ status: 404, json: { error: 'The server knows no such chat.' } })
    const turns = chat.turns.map(({ turn, message, pictures, stopped }) => ({
      turn,
      message,
      // Of a message's pictures the record says a card each, as a server's does: never their bytes.
      ...(pictures ? { pictures: pictures.map(cardOf) } : {}),
      items: [{ type: 'text', text: answerTo(message) }],
      done: true,
      ok: !stopped,
      ...(stopped ? { stopped: true } : {}),
      harness: AGENT.id,
      harnessName: AGENT.name,
    }))
    return route.fulfill({ json: { chatId, diagram: chat.diagram, harness: AGENT.id, running: null, turns, remembers: AGENT.id } })
  }

  /** The kept chats as the list of chats names them, where a case asked for that: as e2e/agent-chats.spec.ts lists its own. */
  const listOfChats = () =>
    [...chats].map(([chatId, chat]) => ({ chatId, diagram: chat.diagram, diagramName: DIAGRAM.name, first: chat.turns[0].message, startedAt: new Date().toISOString(), endedAt: new Date().toISOString(), turns: chat.turns.length, harnessName: AGENT.name, running: false }))

  const heard = async (route: Route): Promise<void> => {
    server.stretches.push(route.request().postDataBuffer()?.length ?? 0)
    if (!server.answers) return route.fulfill({ status: 503, json: { error: 'No Whisper program answers this server.' } })
    if (server.slowMs > 0) await new Promise((done) => setTimeout(done, server.slowMs))
    return route.fulfill({ json: { text: server.next.shift() ?? RECOGNISER_SAYS, ms: server.slowMs } })
  }

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: 'arch3d', api: 1 } })
      if (pathname === '/api/voice') return route.fulfill({ json: { hear: { way: 'whisper', where: 'this machine', answers: server.answers } } })
      if (pathname === '/api/voice/hear' && method === 'POST') return heard(route)
      if (pathname === '/api/agent/harnesses') return route.fulfill({ json: { default: AGENT.id, harnesses: [{ ...AGENT, installed: true, ...more.agent }], keepsChats: true, ...more.list } })
      if (pathname === '/api/agent/chats') return route.fulfill({ json: { chats: server.listsChats ? listOfChats() : [], most: 200, folder: '/work/.chats' } })
      if (pathname === '/api/diagrams' && method === 'POST') {
        diagrams.set(DIAGRAM.id, { document: route.request().postDataJSON(), revision: 1 })
        return route.fulfill({ status: 201, json: { id: DIAGRAM.id, revision: 1 } })
      }
      if (pathname === '/api/diagrams') return route.fulfill({ json: { diagrams: [...diagrams.keys()].map((id) => ({ id, name: DIAGRAM.name })) } })
      const diagram = /^\/api\/diagrams\/([^/]+)(\/.*)?$/.exec(pathname)
      if (diagram) return diagramAsked(route, decodeURIComponent(diagram[1]), diagram[2] ?? '')
      const chat = /^\/api\/agent\/chats\/([^/]+)(\/.*)?$/.exec(pathname)
      if (chat) return chatAsked(route, decodeURIComponent(chat[1]), chat[2] ?? '')
      return route.fulfill({ status: 404, json: { error: `The stand-in server has no ${method} ${pathname}.` } })
    },
  )
  return server
}

/** What the page's made microphone and its guard keep, for a test to read. */
interface MadeMicrophone {
  /** How often the page asked the browser for a microphone. */
  calls: number
  tracks: MediaStreamTrack[]
  /** The tone sounds for so long: a voice, as far as the level can tell. */
  say(ms: number): void
  /** The browser's own speech recognition, replaced: how often the page made one, or started one. */
  recognisersMade: number
  scripted: unknown
}

type WithMic = Window & { __mic: MadeMicrophone; SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }

/**
 * Before the page loads: a microphone that is a made tone (no device of the machine is opened), and the
 * scripted class in the place of the browser's own SpeechRecognition, which may send sound to a service.
 */
export async function madeMicrophone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const here = window as unknown as WithMic
    class Scripted {
      constructor() {
        mic.recognisersMade += 1
      }
      start(): void {}
      stop(): void {}
      abort(): void {}
      addEventListener(): void {}
    }
    const mic: MadeMicrophone = { calls: 0, tracks: [], say: () => {}, recognisersMade: 0, scripted: Scripted }
    here.__mic = mic
    here.SpeechRecognition = here.webkitSpeechRecognition = Scripted
    navigator.mediaDevices.getUserMedia = async () => {
      mic.calls += 1
      const context = new AudioContext()
      const tone = context.createOscillator()
      const gain = context.createGain()
      gain.gain.value = 0
      const out = context.createMediaStreamDestination()
      tone.connect(gain).connect(out)
      tone.start()
      mic.say = (ms) => {
        gain.gain.value = 0.5
        setTimeout(() => (gain.gain.value = 0), ms)
      }
      mic.tracks.push(...out.stream.getTracks())
      return out.stream
    }
  })
}

/**
 * THE HARD RULE'S GUARD: the case stops here unless the page's SpeechRecognition is the scripted class, and it
 * holds that the page made none: talking goes through the app's own server alone.
 */
export async function noRealRecogniser(page: Page): Promise<void> {
  const seen = await page.evaluate(() => {
    const here = window as unknown as WithMic
    return { scripted: here.SpeechRecognition === here.__mic.scripted && here.webkitSpeechRecognition === here.__mic.scripted, made: here.__mic.recognisersMade }
  })
  if (!seen.scripted) throw new Error('STOP: the page has the browser’s real SpeechRecognition: no case goes on.')
  expect(seen.made, 'the page made no SpeechRecognition').toBe(0)
}

export const microphone = (page: Page) =>
  page.evaluate(() => {
    const { calls, tracks } = (window as unknown as WithMic).__mic
    return { calls, open: tracks.filter((track) => track.readyState === 'live').length }
  })

/** One sentence: the recogniser is told its words, and the tone sounds for 1.2 seconds. */
export async function say(page: Page, server: StandIn, words: string): Promise<void> {
  server.next.push(words)
  await page.evaluate(() => (window as unknown as WithMic).__mic.say(1200))
}

/** Where a page opens: a plain diagram (Basic) or AI factory, in the classic interface or the simple one. */
export interface OpensIn {
  app: 'basic' | 'factory'
  shell: 'full' | 'lean'
}

/**
 * The example in the workspace, by the Agent tab's own button, with the box ready and the made microphone in place.
 * With `opensIn` the address names the app and the interface; the simple interface opens the chat by "Agent" of its top line.
 */
export async function openOnWorkspaceDiagram(page: Page, size: { width: number; height: number } = { width: 1280, height: 720 }, theme: 'dark' | 'light' = 'dark', sample = 'ticket-to-pull-request', opensIn?: OpensIn): Promise<string[]> {
  await page.setViewportSize(size)
  const errors = await openApp(page, `sample=${sample}&mode=2d&theme=${theme}${opensIn ? `&app=${opensIn.app}&shell=${opensIn.shell}` : ''}`)
  await noRealRecogniser(page)
  await (opensIn?.shell === 'lean' ? page.locator('button.chrome-agent[data-command="agent.chat"]') : sideTab(page, 'Agent')).click()
  await page.getByRole('button', { name: 'Save to the workspace and continue' }).click()
  await expect(page.locator('[data-agent-message]')).toBeVisible()
  await expect.poll(() => new URL(page.url()).searchParams.get('doc')).toBe(DIAGRAM.id)
  return errors
}

/** A press of the real pointer in the middle of what the selector names. */
export async function press(page: Page, selector: string): Promise<void> {
  const box = (await page.locator(selector).first().boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

/** Turns the microphone on by its button: the sentence before the browser's question, "Go on" by Enter, the sign. */
export async function turnOn(page: Page): Promise<void> {
  await press(page, '[data-voice-mic]')
  await expect(page.locator('[data-voice-asking]')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-voice-sign="on"] .voice-sign__state')).toHaveText('Listening')
}
