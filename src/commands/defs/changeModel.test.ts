// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { entry } from '../../files/table'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { bodyModel } from '../../solid/body'
import { useDoc } from '../../store/docStore'
import { runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, node, resetApp, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

/** A shape that stands by a stored 3D model, changed into another sort of shape by the window's commands, and brought back by Undo. */

const tower = entry('tower.stl.solid', { type: 'application/octet-stream', bytes: 32 + 18 * 12, hash: 'ab'.repeat(32) }, { solid: { triangles: 12, box: [0.5, 0.25, 1], plain: true } })

function drawing(): ArchDocument {
  const document = createDocument('Model')
  document.files = { f1: tower }
  document.nodes.tower = { ...createNode({ id: 'tower', kind: 'art', layerId: document.groundLayerId, label: 'Tower', size: { width: 80, depth: 160, height: 160 } }), file: 'f1' }
  return document
}

describe('a 3D model that becomes another sort of shape', () => {
  it('is that outline with no file, and the model again after one Undo: its stored form never left the drawing', () => {
    resetApp(drawing())
    select(['tower'])
    runCommand('style.shape.box')
    expect({ kind: node('tower').kind, file: node('tower').file, label: node('tower').label }).toEqual({ kind: 'box', file: undefined, label: 'Tower' })
    expect(doc().files).toEqual({ f1: tower })
    useDoc.getState().undo()
    expect(node('tower')).toMatchObject({ kind: 'art', file: 'f1', size: { width: 80, depth: 160, height: 160 } })
    expect(bodyModel(node('tower'), doc().files)).toBe(doc().files?.f1)
  })

  it('is the ready-made shape with no file, and the model again after one Undo', () => {
    resetApp(drawing())
    useDoc.getState().becomeShape(['tower'], { concept: 'queue' })
    expect({ concept: node('tower').concept, file: node('tower').file }).toEqual({ concept: 'queue', file: undefined })
    expect(bodyModel(node('tower'), doc().files)).toBeNull()
    useDoc.getState().undo()
    expect(bodyModel(node('tower'), doc().files)).toBe(doc().files?.f1)
  })
})
