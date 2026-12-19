// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { NOTE_DOC } from '../../ui/noteDoc/noteDocCommands'
import { runCommand } from '../registry'
import { RENAME } from '../renameId'
import { registerAllCommands } from './index'
import { resetApp, select, ui } from './testkit'

/*
 * "Rename" on a sticky note: a note that reads as Markdown (src/model/noteDoc.ts) opens in its dialog, where it
 * is laid as a page; every other shape, a plain sticky note too, opens its words in place.
 */

function drawing(): ArchDocument {
  const made = createDocument('Test')
  made.layers = [createLayer('Base', 0, 'base')]
  made.groundLayerId = 'base'
  made.nodes.memo = createNode({ id: 'memo', layerId: 'base', kind: 'note', x: 0, z: 0, label: '# Rota' })
  made.nodes.memo.labelAs = 'markdown'
  made.nodes.plain = createNode({ id: 'plain', layerId: 'base', kind: 'note', x: 300, z: 0, label: '# Rota' })
  made.nodes.box = createNode({ id: 'box', layerId: 'base', kind: 'box', x: 600, z: 0, label: 'Desk' })
  made.nodes.box.labelAs = 'markdown'
  return made
}

const opened = () => ({ dialog: ui().dialog, editing: ui().editing })

beforeAll(() => {
  registerAllCommands()
})
beforeEach(() => {
  resetApp(drawing())
})

describe('Rename on a sticky note', () => {
  it('opens the dialog of a note that reads as Markdown, and no field in place', () => {
    select(['memo'])
    expect(runCommand(RENAME)).toBe(true)
    expect(opened()).toEqual({ dialog: NOTE_DOC, editing: null })
  })

  it('opens the words of a plain sticky note in place, whatever marks its text holds', () => {
    select(['plain'])
    expect(runCommand(RENAME)).toBe(true)
    expect(opened()).toEqual({ dialog: null, editing: { type: 'node', id: 'plain' } })
  })

  it('opens the name of a box in place, whatever word it was left with', () => {
    select(['box'])
    expect(runCommand(RENAME)).toBe(true)
    expect(opened()).toEqual({ dialog: null, editing: { type: 'node', id: 'box' } })
  })
})
