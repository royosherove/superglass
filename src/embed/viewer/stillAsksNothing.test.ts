// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { holdReadOnly } from '../../store/docStore'
import { useWorkspaceNames } from '../../ui/linkedDiagram/workspaceNames'
import { holdStill } from './holdStill'

afterEach(() => {
  holdReadOnly(false)
  useWorkspaceNames.setState({ names: undefined })
})

describe('a drawing on the still stage', () => {
  it('has no workspace behind it: the names of its diagrams are none, so a shape that links to a diagram asks no server for them', () => {
    expect(useWorkspaceNames.getState().names).toBeUndefined()
    holdStill(createDocument('A drawing'))
    expect(useWorkspaceNames.getState().names).toBeNull()
  })
})
