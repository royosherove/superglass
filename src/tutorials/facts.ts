import { openScenario, useRun } from '../factory'
import type { EdgeItem, ID, NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { Facts, Tutorial } from './types'

/**
 * The app as a task's `done` reads it, and the few questions most lessons ask of it. Everything is read from the
 * app's own state at the moment it is asked; nothing here changes anything.
 */

/** Whether the page shows an element that matches: it is there, and it has a size. False where there is no page. */
export function shows(selector: string): boolean {
  if (typeof document === 'undefined') return false
  try {
    for (const el of document.querySelectorAll(selector)) {
      const box = el.getBoundingClientRect()
      if (box.width > 0 && box.height > 0) return true
    }
  } catch {
    // A selector the page cannot read shows nothing.
  }
  return false
}

/** The facts now. `own` is what the tutorial's `facts` answers at this moment. */
export function readFacts(tutorial: Pick<Tutorial, 'facts'> | null): Facts {
  const { doc, past, future } = useDoc.getState()
  let own: unknown
  try {
    own = tutorial?.facts?.()
  } catch {
    own = undefined
  }
  return { doc, undo: past.length, redo: future.length, ui: useUI.getState(), run: useRun.getState(), scenario: openScenario(), own, shows }
}

const written = (name: string): string => name.trim().toLowerCase()

/** The shapes with this written on them (trimmed, any case). */
export function shapesNamed(facts: Pick<Facts, 'doc'>, name: string): NodeItem[] {
  return Object.values(facts.doc.nodes).filter((node) => written(node.label) === written(name))
}

/** The first shape with this written on it, or null. */
export function shapeNamed(facts: Pick<Facts, 'doc'>, name: string): NodeItem | null {
  return shapesNamed(facts, name)[0] ?? null
}

/** What is written on the selected shapes, in the order they were selected. */
export function selectedNames(facts: Pick<Facts, 'doc' | 'ui'>): string[] {
  return facts.ui.selection.nodeIds.map((id) => facts.doc.nodes[id]?.label ?? '')
}

/** Whether these shapes, and nothing else, are selected, in this order. */
export function selectionIs(facts: Pick<Facts, 'doc' | 'ui'>, names: readonly string[]): boolean {
  const selected = selectedNames(facts)
  return facts.ui.selection.edgeIds.length === 0 && selected.length === names.length && selected.every((name, i) => written(name) === written(names[i]))
}

/** The connectors that leave a shape. */
export function connectorsFrom(facts: Pick<Facts, 'doc'>, shape: ID): EdgeItem[] {
  return Object.values(facts.doc.edges).filter((edge) => edge.source.nodeId === shape)
}

export function shapeCount(facts: Pick<Facts, 'doc'>): number {
  return Object.keys(facts.doc.nodes).length
}
