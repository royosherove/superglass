import { afterAll, describe, expect, it } from 'vitest'
import { OPS } from '../cli/vocabulary'
import { LIGHTS_BESIDE, LOOKS_WORN, SHOWS_ADDS, STARTS_AGAIN_MEANS } from '../src/api/stepWords'
import { closeThreeDoors, freshWorkspace, toolsOfMcp } from './threeDoors'

afterAll(closeThreeDoors)

describe('what an agent is told of a step that starts the work again, and of "shows"', () => {
  it('the description of the steps of set_scenario names the field and says what "shows" does', async () => {
    const tools = await toolsOfMcp(await freshWorkspace())
    const steps: string = tools.find((tool) => tool.name === 'set_scenario')?.inputSchema.properties?.steps.description ?? ''
    expect(steps).toContain(`"startsAgain": true (${STARTS_AGAIN_MEANS})`)
    expect(steps).toContain(SHOWS_ADDS)
  })

  it('the signature of setScenario names the field among those of a step and among what setStep keeps, and says what "shows" does', () => {
    const { signature } = OPS.find((doc) => doc.op === 'setScenario')!
    expect(signature).toContain(`startsAgain: true (${STARTS_AGAIN_MEANS})`)
    expect(signature).toContain(`shows [shapes that come onto the stage with the step] (${SHOWS_ADDS})`)
    expect(signature).toContain('its id, notes, shot, shows, looks, lights and startsAgain too')
  })

  it('the description of the steps of set_scenario and the signature of setScenario say what "looks" does, in one sentence', async () => {
    const tools = await toolsOfMcp(await freshWorkspace())
    const steps: string = tools.find((tool) => tool.name === 'set_scenario')?.inputSchema.properties?.steps.description ?? ''
    expect(steps).toContain(`[{ "node": "Account A", "label": "A: closed", "state": "closed", "style": { "fill": "#8a8f98" } }], or { "node": "Account A", "asDrawn": true } to put one back. ${LOOKS_WORN})`)
    expect(OPS.find((doc) => doc.op === 'setScenario')!.signature).toContain(`looks [{node, label, state, style: {fill}} or {node, asDrawn: true}] (${LOOKS_WORN})`)
  })

  it('the description of the steps of set_scenario and the signature of setScenario say what "lights" does, in one sentence', async () => {
    const tools = await toolsOfMcp(await freshWorkspace())
    const steps: string = tools.find((tool) => tool.name === 'set_scenario')?.inputSchema.properties?.steps.description ?? ''
    expect(steps).toContain(`"lights" (the other shapes and connectors that take part in this step: [{ "node": "Controller" }, { "connector": "Controller -> Account A" }]. ${LIGHTS_BESIDE})`)
    expect(OPS.find((doc) => doc.op === 'setScenario')!.signature).toContain(`lights [{node} or {connector: "A -> B"}] (${LIGHTS_BESIDE})`)
  })

  it('both say that the field goes on a step of one hop', () => {
    expect(STARTS_AGAIN_MEANS).toBe('on a step of one hop: the work starts again at the shape the step leaves, and nothing travels to it')
  })
})
