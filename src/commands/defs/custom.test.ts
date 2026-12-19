import { describe, expect, it } from 'vitest'
import { FORMS_READ } from '../../drop/words'
import { commandHint, splitDefs } from '../meta'
import { listed } from '../palette/testkit'
import { customCommands } from './custom'

describe('“My shapes…” in the list of commands', () => {
  const commands = splitDefs(customCommands())

  it.each(['my shapes', 'pack', 'packs', 'icon pack', 'my icons', 'icon', 'icons', 'import'])('is found by “%s”, as a person asks for a pack', (typed) => {
    expect(listed(commands, typed).map((row) => row.command.id)).toContain('insert.myShapes')
  })

  it('says under its name what the list holds: a pack brings pictures, and the word icon is left to the icon set', () => {
    expect(commandHint('insert.myShapes')).toBe('Your own shapes, the ones you kept, and the pictures of your packs')
  })
})

describe('the command that adds a file of any kind, in the list of commands', () => {
  const commands = splitDefs(customCommands())

  it.each(FORMS_READ)('is found by “%s”, a form of 3D model that is read', (form) => {
    expect(listed(commands, form.toLowerCase()).map((row) => row.command.id)).toContain('insert.file')
  })
})
