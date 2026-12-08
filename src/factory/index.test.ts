import { describe, expect, it } from 'vitest'
import * as factory from './index'
import * as runStore from './runStore'
import * as stage from './stage'
import * as waits from './waits'

/**
 * What the runtime's index passes on for the chapter "What work waits for" (ai-factory-toc.md, T9.3 and T9.4):
 * each name is the one function of the file that has it, so that a
 * view, the shell and a command that import `src/factory` read what the stage and the store read.
 */
describe('what the runtime passes on of what work waits for', () => {
  it('passes on the store’s reading of the bottleneck, its trail’s fingerprint and what the strip is handed', () => {
    expect(factory.registerConstraint).toBe(runStore.registerConstraint)
    expect(factory.chipWaits).toBe(runStore.chipWaits)
    expect(factory.useRun).toBe(runStore.useRun)
    // The fingerprint of a round's ground has one writer, the pure folder's.
    expect(factory.groundOf).toBe(waits.groundOf)
  })

  it('passes on the stage’s functions of the signs, their bar and their moment among them', () => {
    expect(factory.stageLeast).toBe(stage.stageLeast)
    expect(factory.stageMoment).toBe(stage.stageMoment)
    expect(factory.stageTies).toBe(stage.stageTies)
    expect(factory.stageWaits).toBe(stage.stageWaits)
    expect(factory.waitCard).toBe(stage.waitCard)
    // The chain a wait's card lights, for an agent's pick to frame.
    expect(factory.chainOfCard).toBe(stage.chainOfCard)
    expect(factory.restBeatsFrom).toBe(stage.restBeatsFrom)
    // And the whole stage under its name, as before.
    expect(factory.stage.stageLeast).toBe(stage.stageLeast)
    expect(typeof factory.stageLeast()).toBe('number')
  })

  it('passes on the shapes the step in hand touches, for whoever orders the names on the stage', () => {
    expect(factory.stepShapes).toBe(stage.stepShapes)
    expect(factory.stage.stepShapes).toBe(stage.stepShapes)
    // With no run on the stage it names none.
    expect(factory.stepShapes()).toEqual([])
  })

  it('passes on the exporter’s switch for a single picture beside the one that leaves the run out', () => {
    expect(factory.stillPicture).toBe(stage.stillPicture)
    expect(factory.hideRun).toBe(stage.hideRun)
    expect(factory.stage.stillPicture).toBe(stage.stillPicture)
  })

  it('passes on what “Prove it” says of a trial that leaves the scenario again, for the session that puts it on the stage', () => {
    expect(factory.noteTrial).toBe(runStore.noteTrial)
    expect(factory.noteTrial satisfies (whatIf: string) => void).toBe(runStore.noteTrial)
  })
})
