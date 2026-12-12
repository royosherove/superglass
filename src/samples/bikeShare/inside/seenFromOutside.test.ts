import { describe, expect, it } from 'vitest'
import { conceptById, conceptLook } from '../../../model/defaults'
import type { ConceptSpec } from '../../../model/defaults'
import type { DiagramContent, NodeItem } from '../../../model/types'
import { CAST, standingFree } from '../cast'
import type { ContainerKey } from '../cast'
import { c4Model } from '../c4Model'
import { THEMES } from './messagesAndTables.testkit'

/** Each system of the context that others build, with the diagram that it opens. */
function systemsOfOthers(theme: string): Array<{ system: NodeItem; diagram: (DiagramContent & { name: string }) | undefined }> {
  const drawing = c4Model(theme)
  return Object.values(drawing.nodes)
    .filter((node) => node.concept === 'c4-external-system')
    .map((system) => ({ system, diagram: drawing.diagrams?.[system.explodesTo ?? ''] }))
}

/** Whether a shape stands inside a frame. */
const within = (frame: NodeItem, node: NodeItem): boolean =>
  Math.abs(node.position.x - frame.position.x) < frame.size.width / 2 && Math.abs(node.position.z - frame.position.z) < frame.size.depth / 2

describe.each(THEMES)('a system that others build, opened in the bike share, in the %s theme', (theme) => {
  it('opens a diagram with one frame, worded as the system itself, and no label of the diagram holds the word "boundary"', () => {
    const systems = systemsOfOthers(theme)
    expect(systems.map(({ system }) => system.label.split('\n')[0])).toEqual(['Payment provider', 'Map service'])
    for (const { system, diagram } of systems) {
      const shapes = Object.values(diagram?.nodes ?? {})
      expect(shapes.filter((node) => node.kind === 'zone').map((frame) => [frame.concept, frame.label]), system.label).toEqual([['c4-boundary', system.label]])
      const words = [diagram?.name, ...(diagram?.layers ?? []).map((layer) => layer.name), ...shapes.map((node) => node.label), ...Object.values(diagram?.edges ?? {}).map((edge) => edge.label)]
      for (const label of words) expect(label, system.label).not.toMatch(/boundary/i)
    }
  })

  it('draws each part inside the frame as a container, grey as the system is, with no picture, and each container of the bike share outside the frame as the shape of its kind', () => {
    for (const { system, diagram } of systemsOfOthers(theme)) {
      const shapes = Object.values(diagram?.nodes ?? {})
      const frame = shapes.find((node) => node.kind === 'zone') as NodeItem
      const boxes = shapes.filter((node) => node !== frame)
      const parts = boxes.filter((node) => within(frame, node))
      expect(parts.length, system.label).toBeGreaterThanOrEqual(3)
      for (const part of parts) {
        expect([part.concept, part.style.fill, part.art], part.label).toEqual(['c4-container', system.style.fill, undefined])
        expect(part.label, part.label).toMatch(/^[A-Z][a-z]+( [a-z]+)?\n\[Container: [A-Za-z ]+\]$/)
      }
      const ours = boxes.filter((node) => !within(frame, node))
      expect(ours.length, system.label).toBeGreaterThanOrEqual(1)
      for (const box of ours) {
        const key = (Object.keys(CAST) as ContainerKey[]).find((one) => CAST[one].label === box.label) as ContainerKey
        const inTheSet = conceptLook(conceptById(standingFree(key).concept) as ConceptSpec, theme)
        expect([box.concept, box.kind, box.art], box.label).toEqual([standingFree(key).concept, inTheSet.kind, inTheSet.art])
        expect(box.style.fill, box.label).not.toBe(system.style.fill)
      }
    }
  })
})
