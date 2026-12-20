import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import { readFactory } from '../factory/engine'
import { playable } from '../factory/playable'
import { stationLook } from '../factory/stage'
import { scenariosOf } from '../model/factory'
import { notMeantToRun } from '../model/notMeantToRun'
import type { ArchDocument } from '../model/types'
import { flowsWouldPlay } from '../sim/playsAlone'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { loadSample } from './index'

/*
 * WHAT A BROWSER SPEC LEANS ON IN AN EXAMPLE THAT SHIPS. A spec that opens an example for what the example
 * holds or lacks goes red only in a browser when the example changes. Each row here names such a spec, the
 * examples it opens and one answer of the code that the spec needs of them, so a change of an example is red
 * here, by the name of the spec, before a browser runs.
 *
 * The table is kept by hand: a spec that opens an example for what it holds or lacks is added here by whoever
 * writes it. A leaning that no single answer of the code says is left out, so that no rule is written a second
 * time in a row.
 */

const E2E = fileURLToPath(new URL('../../e2e/', import.meta.url))

/** What a spec needs of an example, asked of the code with the example open on the stage. */
type Leaning = (doc: ArchDocument) => boolean

const noWorkWouldStep: Leaning = (doc) => !playable(readFactory(doc), scenariosOf(doc)[0]).can
const aDotWouldTravel: Leaning = () => flowsWouldPlay()
const saysNothingOfWork: Leaning = (doc) => notMeantToRun(doc)
const saysHowWorkRuns: Leaning = (doc) => !notMeantToRun(doc)
const noShapeSaysNumbers: Leaning = (doc) => Object.keys(doc.nodes).every((shape) => !stationLook(shape).badge)

interface Row {
  spec: string
  examples: readonly string[]
  needs: string
  holds: Leaning
}

const PLAYS_DOTS = ['data-flows', 'attack-tree'] as const
const QUIET_CARDS = ['open-factory-ticket-line', 'open-factory-page-line'] as const

const ROWS: readonly Row[] = [
  { spec: 'flows-play-alone.spec.ts', examples: PLAYS_DOTS, needs: 'no piece of work would take a step', holds: noWorkWouldStep },
  { spec: 'flows-play-alone.spec.ts', examples: PLAYS_DOTS, needs: 'a dot would travel along a connector', holds: aDotWouldTravel },
  { spec: 'picture-play.spec.ts', examples: ['open-factory-ticket-line'], needs: 'nothing in the example says how work runs', holds: saysNothingOfWork },
  { spec: 'picture-play.spec.ts', examples: ['failed-run'], needs: 'the example says how work runs', holds: saysHowWorkRuns },
  { spec: 'picture-doors.spec.ts', examples: QUIET_CARDS, needs: 'nothing in the example says how work runs', holds: saysNothingOfWork },
  { spec: 'picture-numbers.spec.ts', examples: ['tiny'], needs: 'nothing in the example says how work runs', holds: saysNothingOfWork },
  { spec: 'picture-numbers.spec.ts', examples: ['tiny'], needs: 'no shape says a line of numbers', holds: noShapeSaysNumbers },
]

const CASES = ROWS.flatMap((row) => row.examples.map((example) => ({ ...row, example })))
/** Each spec with each example it opens, once. */
const OPENED = [...new Set(CASES.map(({ spec, example }) => `${spec} ${example}`))].map((pair) => pair.split(' '))

/** True where the text of a spec opens this example: by its address, or by its id in a list of the spec. */
function opens(specText: string, example: string): boolean {
  return new RegExp(`sample=${example}(?![\\w-])`).test(specText) || specText.includes(`'${example}'`)
}

/** The example on the stage of AI factory in Build, with the shapes showing their numbers. */
function onStage(example: string): ArchDocument {
  useDoc.getState().setDocument(loadSample(example) as ArchDocument)
  return useDoc.getState().doc
}

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', presenting: false, exporting: false, shownNodeIds: null })
  useUI.getState().setLens('setup')
})

describe('what a browser spec leans on in an example that ships', () => {
  it.each(OPENED)('e2e/%s opens %s', (spec, example) => {
    expect(opens(readFileSync(`${E2E}${spec}`, 'utf8'), example)).toBe(true)
  })

  it.each(CASES)('e2e/$spec needs of $example: $needs', ({ example, holds }) => {
    expect(holds(onStage(example))).toBe(true)
  })

  it('each answer is another on an example that the specs do not open for it', () => {
    const playsARun = onStage('ticket-to-pull-request')
    expect(noWorkWouldStep(playsARun)).toBe(false)
    expect(saysNothingOfWork(playsARun)).toBe(false)
    expect(noShapeSaysNumbers(playsARun)).toBe(false)
    expect(aDotWouldTravel(onStage('loops'))).toBe(false)
    expect(opens("openApp(page, 'mode=2d&sample=data-flows-more')", 'data-flows')).toBe(false)
    expect(opens("openApp(page, 'mode=2d&sample=data-flows')", 'data-flows')).toBe(true)
    expect(saysHowWorkRuns(onStage('tiny'))).toBe(false)
  })
})
