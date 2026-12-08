import { addImageFromFile } from '../../commands/images'
import { useUI } from '../../store/uiStore'
import { runOr } from './run'

/** What the rail's tool and help buttons do: the command when it is registered, the store action otherwise. */

export type RailTool = 'select' | 'hand' | 'connect'

export function chooseTool(tool: RailTool): void {
  runOr(`tool.${tool}`, () => useUI.getState().setTool(tool))
}

export function openPalette(): void {
  runOr('help.palette', () => useUI.getState().openDialog('palette'))
}

export function openShortcuts(): void {
  runOr('help.shortcuts', () => useUI.getState().openDialog('shortcuts'))
}

/** Asks for a picture file and adds it to the diagram as an image shape. */
export function addImage(): void {
  runOr('insert.image', pickImageFile)
}

function pickImageFile(): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    if (!file) return
    const refuse = () =>
      useUI.getState().toast('That file could not be added as a picture. Try a PNG, JPEG, SVG or WebP file.', 'error')
    addImageFromFile(file).then((id) => {
      if (!id) refuse()
    }, refuse)
  })
  input.click()
}

/** Hands the keyboard back to the stage: once a shape is armed, the next thing that happens is on the stage. */
export function releaseFocus(): void {
  const el = document.activeElement
  if (el instanceof HTMLElement && el !== document.body) el.blur()
}
