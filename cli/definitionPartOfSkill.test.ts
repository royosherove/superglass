import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createFromOps } from '../src/api'
import { quoted } from '../src/api/labelSaid'
import { NEED_TYPE, allowedNeeds, loadMap, sharedNeeds } from '../src/definition/map'
import type { DefinitionMap, Need } from '../src/definition/map'
import { CARD_FACT, FACT, GATE_NEED, MODE, conditionOf, constraintOf, needFact, needOf, slotIs } from '../src/definition/words'
import { DEFINITION_FILE_END, writeDefinition } from '../src/definition/write'
import type { Written } from '../src/definition/write'
import { inReadingOrder } from '../src/factory/engine/readingOrder'
import { importer } from '../src/import/definition'
import type { ArchDocument } from '../src/model/types'
import { FACTORY_LIMITS } from '../src/model/validate'
import { SAMPLES } from '../src/samples'
import { anchorOf, onOneLine, partUnder, read } from '../src/testing/pages'
import { SAVE_TITLE } from '../src/ui/definition/saveWords'

/**
 * What the reference of the skill says of drawing a factory definition, held against the code: its list of
 * operations is cut out of the page, applied, written as a file and opened again, and the ids, the names and
 * the numbers that its sentences say are read from the code.
 */

const HEADING = 'A factory definition: slots and what they need'
const PAGE = read('skills/superglass/reference.md')
const PART = partUnder(PAGE, HEADING)
const SAID = onOneLine(PART)

type Op = { op: string; id?: string; factory?: { facts?: Record<string, string> } }
const LIST = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(PART)?.[1] ?? '[]') as Op[]
const drawn = (): ArchDocument => createFromOps('Example', LIST).doc

async function written(doc: ArchDocument): Promise<Written> {
  const out = writeDefinition(doc, await loadMap(), { say: quoted, inReadingOrder })
  if ('refused' in out) throw new Error(out.refused)
  return out
}

/** What the part names in code marks in the sentence that begins so, as far as the sentence goes. */
const namedAfter = (lead: string): string[] => [...(SAID.split(lead)[1]?.split(/\.(?: |$)/)[0] ?? '').matchAll(/`([^`]+)`/g)].map((found) => found[1])
/** Everything that the part names in code marks. */
const NAMED = [...PART.matchAll(/`([^`\n]+)`/g)].map((found) => found[1])
const EXAMPLES = new Set(SAMPLES.map((sample) => sample.id))
const everyNeed = (map: DefinitionMap): Set<string> => new Set([...Object.values(map.is).flatMap((entry) => entry.needs ?? []), ...sharedNeeds(map)].map((need) => need.key))
const needsFor = (map: DefinitionMap, is: string): Need[] => Object.values(allowedNeeds(map, is)).flat()

describe('the part of the skill on a factory definition', () => {
  it('stands under its heading after the catalogue of concepts, and the list of contents and SKILL.md lead to it', () => {
    expect(PART).not.toBe('')
    expect(PAGE.indexOf(`\n## ${HEADING}\n`)).toBeGreaterThan(PAGE.indexOf('\n## Shapes: the concept catalogue\n'))
    expect(PAGE.split('\n')).toContain(`- [${HEADING}](#${anchorOf(HEADING)})`)
    expect(read('skills/superglass/SKILL.md')).toContain(`\`reference.md\`, "${HEADING}"`)
  })

  it('has one list of operations, 16 at the most, that applies as written', () => {
    expect(PART.match(/```json\n/g)).toHaveLength(1)
    expect(LIST.length).toBeGreaterThan(0)
    expect(LIST.length).toBeLessThanOrEqual(16)
    const made = createFromOps('Example', LIST)
    expect(made.results).toHaveLength(LIST.length)
    expect(made.warnings).toEqual([])
  })

  it('has a list that is written as a file with nothing left out and with the slots and the form that the part counts', async () => {
    const file = await written(drawn())
    expect(file.leftOut).toEqual([])
    expect(file.checks).toBe(0)
    expect(SAID).toContain(`saves it as a file of ${file.slots} slots and ${file.forms} form with nothing left out`)
  })

  it('has a list whose file, opened and written again, is the same to the byte', async () => {
    const file = await written(drawn())
    const opened = await importer.read(new TextEncoder().encode(file.text), `copied${DEFINITION_FILE_END}`)
    if ('refused' in opened) throw new Error(JSON.stringify(opened.refused))
    expect(opened.leftOut).toEqual([])
    expect((await written(opened.doc)).text).toBe(file.text)
  })

  it('names the shapes of the pack, all of them and no other', () => {
    const shapes = readdirSync(new URL('../builtin/abstract/shapes/', import.meta.url)).map((file) => file.replace(/\.json$/, ''))
    const named = new Set(NAMED.filter((word) => /^abstract-[a-z-]+$/.test(word) && !EXAMPLES.has(word)))
    expect([...named].sort()).toEqual(shapes.sort())
  })

  it('names the facts of a slot and of the card by the words of the code', async () => {
    const map = await loadMap()
    expect(namedAfter("A slot's facts go by these names: ")).toEqual(Object.values(FACT))
    const ofCard = namedAfter('On the card the facts are ')
    expect(ofCard.filter((name) => !name.includes('.'))).toEqual([CARD_FACT.factory, CARD_FACT.revision, CARD_FACT.prefer])
    const constraints = ofCard.filter((name) => name.includes('.') && !name.endsWith('.'))
    expect(constraints).not.toEqual([])
    for (const name of constraints) expect(sharedNeeds(map).map((need) => need.key)).toContain(constraintOf(name))
  })

  it('names in its sentences only needs that the map has', async () => {
    const needs = everyNeed(await loadMap())
    const named = NAMED.filter((word) => /^needs\.[a-z]/.test(word))
    expect(named.length).toBeGreaterThan(2)
    for (const name of named) expect(needs, name).toContain(conditionOf(name)?.need ?? needOf(name))
  })

  it('has a list in which every fact is a word of the code and every need is a need of the map for its slot, one of each kind', async () => {
    const map = await loadMap()
    const doc = drawn()
    const kinds = new Set<string>()
    for (const { id, factory } of LIST) {
      const shape = id === undefined ? undefined : doc.nodes[id]
      for (const fact of Object.keys(factory?.facts ?? {})) {
        const need = needOf(fact)
        if (need === undefined) {
          expect([...Object.values(FACT), ...Object.values(CARD_FACT)], `${id}: ${fact}`).toContain(fact)
          continue
        }
        const asked = needsFor(map, (shape && slotIs(shape, map)) ?? '').find((each) => each.key === need)
        expect(asked, `${id}: ${fact}`).toBeDefined()
        kinds.add(asked?.type ?? '')
      }
    }
    for (const kind of [NEED_TYPE.amount, NEED_TYPE.count, NEED_TYPE.words, NEED_TYPE.flag, NEED_TYPE.list]) expect(kinds).toContain(kind)
  })

  it('says who decides at a gate with the three words of the code', () => {
    expect(namedAfter('A gate says who decides in ')).toEqual([needFact(GATE_NEED.mode), ...Object.values(MODE)])
  })

  it('says the room of a shape with the numbers of the code', () => {
    const { facts, factName, factValue } = FACTORY_LIMITS
    expect(SAID).toContain(`A shape holds ${facts} facts at the most; the name of a fact has ${factName} letters at the most and its value ${factValue}.`)
  })

  it('names two examples of the app and the command that saves the file by its title', () => {
    const named = NAMED.filter((word) => EXAMPLES.has(word))
    expect(new Set(named).size).toBe(2)
    expect(SAID).toContain(`"${SAVE_TITLE}"`)
  })
})
