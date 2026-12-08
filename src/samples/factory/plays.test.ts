import { describe, expect, it } from 'vitest'
import { PLAYS } from '../../factory/bottleneck'
import { parseDocument, serializeDocument } from '../../model/validate'
import type { ArchDocument, WhatIf } from '../../model/types'
import { agentPlatform } from './agentPlatform'
import { PLATFORM_PLAYS } from './agentPlatformScenarios'
import { alarmAtNight } from './alarmAtNight'
import { emailsFiltered } from './emailsFiltered'
import { withPlays } from './kit'
import { lineToFinish } from './lineToFinish'
import { reviewBottleneck } from './reviewBottleneck'
import { ticketToPullRequest } from './ticketToPullRequest'

/*
 * The thing to try each of the examples' own what-ifs is (ai-factory-toc.md, T5.4 and row 21 of T10): `play` on
 * the eight what-ifs the chapter names and on "Twice the tickets", which is exactly what "Send more work until it
 * no longer keeps up" offers on its example, and on no other, so that in the Bottleneck view the
 * examples' own stand in their places and a Try of that entry uses the what-if that is there.
 */

const EXAMPLES: Record<string, () => ArchDocument> = {
  'Review becomes the bottleneck': reviewBottleneck,
  'A ticket becomes a merged pull request': ticketToPullRequest,
  'Emails filtered': emailsFiltered,
  'Alarm at night': alarmAtNight,
  'Agent platform 2027': agentPlatform,
  'The line to the finish': lineToFinish,
}

/** The thirty ids of T5.3, under the one of the five each stands under. */
const THIRTY: Record<string, 1 | 2 | 3 | 4 | 5> = {
  prove: 1, push: 1,
  allHours: 2, coverHours: 2, letGo: 2, sendLess: 2, shorter: 2, catchBefore: 2, capLaps: 2, carryOn: 2, oneByOne: 2, oneForMany: 2, sooner: 2,
  startLess: 3, takeIn: 3, passOn: 3, spendLess: 3, gauge: 3, machinesFirst: 3, oldestFirst: 3,
  oneMore: 4, slowestPart: 4, machines: 4, modelLimit: 4, buyTime: 4, budget: 4, takeOut: 4, fastLane: 4,
  oldRules: 5, guard: 5,
}

const whatIfsOf = (doc: ArchDocument): WhatIf[] => (doc.factory?.scenarios ?? []).flatMap((scenario) => scenario.whatIfs ?? [])
/** "what-if's name: play", for every what-if of an example that has one, in the order of the file. */
const named = (doc: ArchDocument): string[] => whatIfsOf(doc).filter((one) => one.play !== undefined).map((one) => `${one.name}: ${one.play}`)

describe('the examples’ own what-ifs, and the thing to try each is', () => {
  it('names the eight of the chapter and "Twice the tickets", each with its entry of the playbook, and no other what-if', () => {
    expect(named(reviewBottleneck())).toEqual(['Six reviewers: oneMore', 'Reviewer agents take the routine ones: sendLess', 'Two agents at once: startLess'])
    expect(named(ticketToPullRequest())).toEqual(['Twice the tickets: push', 'A second reviewer: oneMore', 'No human review: takeOut'])
    expect(named(emailsFiltered())).toEqual(['Free its place while it waits: letGo', 'Free its place while it waits: letGo'])
    expect(named(agentPlatform())).toEqual([
      'A second reviewer: oneMore',
      'Clients upload within the hour: sooner',
      'Half the computers: spendLess',
      'No human review: takeOut',
      'Free its place while it waits: letGo',
    ])
    expect(named(alarmAtNight())).toEqual([])
    expect(named(lineToFinish())).toEqual([])
    // Every what-if of the nine names has it, wherever it stands; a what-if of any other name has none.
    const nine = new Map([
      ['Six reviewers', 'oneMore'],
      ['A second reviewer', 'oneMore'],
      ['Reviewer agents take the routine ones', 'sendLess'],
      ['Two agents at once', 'startLess'],
      ['Clients upload within the hour', 'sooner'],
      ['Half the computers', 'spendLess'],
      ['No human review', 'takeOut'],
      ['Free its place while it waits', 'letGo'],
      ['Twice the tickets', 'push'],
    ])
    const seen = new Set<string>()
    for (const [example, build] of Object.entries(EXAMPLES)) {
      for (const whatIf of whatIfsOf(build())) {
        expect(whatIf.play, `${example}, "${whatIf.name}"`).toBe(nine.get(whatIf.name))
        if (whatIf.play !== undefined) seen.add(whatIf.name)
        // Nobody made them but the example: none is marked as the agent's.
        expect(whatIf.by, `${example}, "${whatIf.name}"`).toBeUndefined()
      }
    }
    expect([...seen].sort()).toEqual([...nine.keys()].sort())
  })

  it('names only entries of the playbook: each is one of the thirty of T5.3, and where the playbook has it already, it stands there under its heading', () => {
    const used = new Set(Object.values(EXAMPLES).flatMap((build) => whatIfsOf(build()).flatMap((one) => (one.play === undefined ? [] : [one.play]))))
    expect([...used].sort()).toEqual(['letGo', 'oneMore', 'push', 'sendLess', 'sooner', 'spendLess', 'startLess', 'takeOut'])
    for (const play of used) {
      expect(Object.hasOwn(THIRTY, play), play).toBe(true)
      const written = PLAYS.find((one) => one.id === play)
      if (written) expect(written.of, play).toBe(THIRTY[play])
    }
    for (const play of Object.values(PLATFORM_PLAYS)) expect(Object.hasOwn(THIRTY, play), play).toBe(true)
  })

  it('is kept by a file: an example saved and opened again has every one, and the reader has nothing to say', () => {
    for (const [example, build] of Object.entries(EXAMPLES)) {
      const doc = build()
      const parsed = parseDocument(serializeDocument(doc))
      expect(parsed.warnings, example).toEqual([])
      expect(parsed.repairs, example).toBe(0)
      expect(named(parsed.doc), example).toEqual(named(doc))
    }
    // In the file the thing to try stands after what the what-if is about, before what it changes.
    const six = JSON.parse(serializeDocument(reviewBottleneck())).factory.scenarios.flatMap((scenario: { whatIfs?: object[] }) => scenario.whatIfs ?? [])[0]
    expect(Object.keys(six)).toEqual(['id', 'name', 'about', 'play', 'changes'])
  })

  it('changes nothing else of an example: without the entries the document is the same to the letter', () => {
    for (const [example, build] of Object.entries(EXAMPLES)) {
      const doc = build()
      const bare: ArchDocument = {
        ...doc,
        ...(doc.factory
          ? { factory: { ...doc.factory, scenarios: doc.factory.scenarios.map((scenario) => (scenario.whatIfs ? { ...scenario, whatIfs: scenario.whatIfs.map(({ play: _play, ...rest }) => rest) } : scenario)) } }
          : {}),
      }
      // Given back the entries it has, it is the example again.
      const plays = Object.fromEntries(whatIfsOf(doc).flatMap((one) => (one.play === undefined ? [] : [[one.id.replace(/^w_/, ''), one.play]])))
      expect(Object.keys(plays).length > 0 ? withPlays(bare, plays) : bare, example).toEqual(doc)
    }
  })
})

describe('withPlays', () => {
  it('gives every what-if of a key its entry, in whichever scenario it stands, and leaves the others as they are', () => {
    const doc = emailsFiltered()
    const again = withPlays(doc, { keeps_half: 'sendLess' })
    expect(named(again)).toEqual(['The filter keeps half: sendLess', 'Free its place while it waits: letGo', 'Free its place while it waits: letGo'])
    // The document handed in is not changed.
    expect(named(doc)).toEqual(['Free its place while it waits: letGo', 'Free its place while it waits: letGo'])
    expect(again.nodes).toBe(doc.nodes)
  })

  it('says so when no what-if of the example has a key, or when the example has no scenarios', () => {
    expect(() => withPlays(reviewBottleneck(), { seven_reviewers: 'oneMore' })).toThrow('withPlays: "Review becomes the bottleneck" has no what-if "seven_reviewers"')
    const { factory: _factory, ...plain } = reviewBottleneck()
    expect(() => withPlays(plain, { six_reviewers: 'oneMore' })).toThrow('withPlays: the example has no scenarios')
  })
})
