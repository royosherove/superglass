import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
 * How a press reaches the carry: ONE grant in a file of another seat (scene/interaction/controller.ts). The press
 * on a shape and the press on the inside of a selected zone hand their move gesture to `alongTheStack`, which
 * becomes a carry or stays that move. Every other test of this folder calls the gesture itself and would stay
 * green if a save of the controller from an older text took the lines out, so this one reads the file as it
 * stands, as src/ui/layerSign/mount.test.ts holds its lines of src/App.tsx.
 */

const controller = readFileSync(new URL('../interaction/controller.ts', import.meta.url), 'utf8')

describe("the carry in a person's hand", () => {
  it('is imported by the controller from this folder', () => {
    expect(controller).toContain("import { alongTheStack } from '../layerCarry/carry'")
  })

  it('stands before the move gesture of a press on a shape', () => {
    expect(controller).toContain('start(alongTheStack(press, nodeId, createMoveGesture(press, nodeId,')
  })

  it('stands before the move gesture of a press on the inside of a selected zone, inside its click', () => {
    expect(controller).toContain('withTap(alongTheStack(press, zoneId, createMoveGesture(press, zoneId,')
  })
})
