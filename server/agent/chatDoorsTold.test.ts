import { describe, expect, it } from 'vitest'
import { OPS } from '../../cli/vocabulary'
import { OP_NAMES } from '../../src/api/ops'
import { FLOW_VERBS } from '../../src/api/view'
import { TECH } from '../../src/name.mjs'
import { systemPrompt } from './context'
import { builtinHarnesses, CHAT_TOOLS, DENIED_TOOLS, toolsKey } from './harnesses'
import { toolsNamed } from './testkit'
import { NO_WEB } from './web'
import type { WebGiven } from './web'

/**
 * What the chat's agent is told of the things that are not its to do from the chat, and of the things that it
 * does only when asked, each with the argument or the field that does it. The words are fixed: nothing of a
 * drawing or of a message is read into them, so each line stands the same at every start of a chat.
 */

/** What a turn can be given of the web: none, the sites of the person's message, all of it. */
const WEB: readonly WebGiven[] = [NO_WEB, ['pages.example.org'], 'all']
/** Every start of a chat: plain and in a folder of the person, with each of the three. */
const STARTS = [false, true].flatMap((inFolder) => WEB.map((web) => ({ inFolder, web })))
/** Every key that a recipe can hand the tools under: the ones the app reads, and the ones its own recipes name. */
const KEYS: readonly string[] = [...new Set([...TECH.mcpKey.read, ...builtinHarnesses().map(toolsKey)])]

/** The point on what is done only when asked, to its letter. */
const ON_AN_ASK =
  '- Only when asked: set_view opens a window of the app ("window"), sends a burst ("flow": "burst") and turns the spotlight ("spotlight"), each alone in its call; show_scenario sets the speed of a run ("speed"); the operation layout with "connectorsOnly": true tidies the connectors alone; "picture" in the style of a shape or a zone fills it with a picture.'
/** The most letters of that point. */
const MOST = 356

/** The point on what is not the agent's to do: how many things, which, and where each is done instead. */
const NOT_ITS = /^- (\w+) things are not yours to do from this chat: ([^.]+)\. When the person wants one, say that you cannot and where it is done: ([^.]+)\.$/

describe('the standing instructions, on what is not the agent\'s to do from the chat', () => {
  it.each(STARTS)('speak of browser windows in no line (in a folder: $inFolder, the web: $web)', ({ inFolder, web }) => {
    expect(systemPrompt(inFolder, web).split('\n').filter((line) => /browser windows/i.test(line))).toEqual([])
  })

  it.each(STARTS)('name two things, each with the place where it is done (in a folder: $inFolder, the web: $web)', ({ inFolder, web }) => {
    const points = systemPrompt(inFolder, web).split('\n').filter((line) => line.includes(' are not yours to do from this chat'))
    expect(points).toHaveLength(1)
    const [, count, things, places] = points[0].match(NOT_ITS) ?? []
    const named = things.split(/, | and /)
    expect(count).toBe('Two')
    expect(named).toEqual(['exporting files', 'deleting a diagram'])
    expect(places.split(', ').map((place) => place.split(' with ')[0])).toEqual(named.map((thing) => thing.split(' ')[0]))
  })
})

describe('the standing instructions, on what is done only when asked', () => {
  it.each(STARTS)('say it once, in a point of its own behind the point of set_view under "What the person sees" (in a folder: $inFolder, the web: $web)', ({ inFolder, web }) => {
    const all = systemPrompt(inFolder, web).split('\n')
    expect(all.filter((line) => line.startsWith('- Only when asked: '))).toEqual([ON_AN_ASK])
    const at = all.indexOf(ON_AN_ASK)
    expect(all[at - 1].startsWith('- set_view does more, ')).toBe(true)
    expect(all.slice(0, at).findLast((line) => line !== '' && !line.startsWith('- ') && !line.startsWith('You are '))).toBe('What the person sees')
  })

  it(`say it in plain ASCII on one line of ${MOST} letters at the most, with no brace and no address`, () => {
    expect(ON_AN_ASK).toMatch(/^- [ -~]+$/)
    expect(ON_AN_ASK).not.toMatch(/[{}]|:\/\/|www\.|\b[a-z0-9-]+\.(?:com|org|net|io|dev)\b/i)
    expect(ON_AN_ASK.length).toBeLessThanOrEqual(MOST)
  })

  it('name a burst by a word that the flow of the view takes', () => {
    expect(ON_AN_ASK).toContain('sends a burst ("flow": "burst")')
    expect(FLOW_VERBS).toContain('burst')
  })

  it('name the operation layout and its field that tidies the connectors alone', () => {
    expect(ON_AN_ASK).toContain('the operation layout with "connectorsOnly": true tidies the connectors alone')
    expect(OP_NAMES).toContain('layout')
    expect(OPS.find((doc) => doc.op === 'layout')!.fields).toContain('connectorsOnly')
  })

  it('name a picture by a word that the style of a new shape and of a changed shape takes', () => {
    expect(ON_AN_ASK).toContain('"picture" in the style of a shape or a zone fills it with a picture')
    for (const op of ['addShape', 'updateShape']) expect(OPS.find((doc) => doc.op === op)!.signature, op).toMatch(/style \{[^}]*\bpicture\b/)
  })

  it('name the two tools set_view and show_scenario, both tools of the chat', () => {
    expect(toolsNamed(ON_AN_ASK)).toEqual(['set_view', 'show_scenario'])
    for (const tool of toolsNamed(ON_AN_ASK)) expect(CHAT_TOOLS, tool).toContain(tool)
  })
})

describe('the standing instructions, at every start of a chat and under every key', () => {
  const texts = STARTS.flatMap(({ inFolder, web }) => KEYS.map((key) => systemPrompt(inFolder, web, key)))

  it('name no tool that the chat is denied', () => {
    expect(new Set(texts).size).toBe(STARTS.length * KEYS.length)
    for (const text of texts) expect(DENIED_TOOLS.filter((tool) => text.includes(tool))).toEqual([])
  })
})
