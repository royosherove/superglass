// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawApart } from '../../art/drawn'
import { ASK_MS } from '../../art/room/client'
import { standInImages } from '../../art/testing/browserImages'
import { drawingWith } from '../../art/testing/drawingWith'
import { anExportUnderWay } from '../../art/testing/exportUnderWay'
import { HONEST, svgAddress } from '../../art/testing/madePictures'
import { givenUpByARoom, ROOM_PNG, standInRoomCanvases, standInRooms } from '../../art/testing/standInRoom'
import type { StoodInRooms } from '../../art/testing/standInRoom'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { MyShapesDialog } from './MyShapesDialog'

/**
 * The window "My shapes" in a DOM without layout, on the real stores, in a page where a room may stand
 * (src/art/drawn.ts): the tile of a shape that holds an SVG picture asks the room first. The rooms are stood in for.
 */

let stoodIn: StoodInRooms
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  stoodIn = standInRooms()
  standInImages()
  standInRoomCanvases()
  drawApart(stoodIn.lay, stoodIn.hold)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.setState({ dialog: null })
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Opens the window on a drawing of one image shape that holds the picture. */
function opened(address: string): void {
  useDoc.setState({ doc: drawingWith(address) })
  useUI.setState({ dialog: 'myShapes' })
  act(() => root.render(<MyShapesDialog />))
}

const tile = () => document.querySelector('.my-shapes__picture')!
const shown = () => tile().querySelector('img')?.getAttribute('src')
const saysItDraws = () => tile().querySelector('[role="status"]')?.getAttribute('aria-label')

describe('the tile of a shape that holds an SVG picture, in My shapes', () => {
  it('stands empty and says that the picture is being drawn until the room answers, then shows the room’s pixels', async () => {
    opened(svgAddress(`${HONEST}<!-- tile -->`))
    expect(shown()).toBeUndefined()
    expect(saysItDraws()).toBe('Drawing the picture')
    await act(async () => stoodIn.draws(await stoodIn.standsApart(1)))
    expect(shown()).toBe(ROOM_PNG)
    expect(saysItDraws()).toBeUndefined()
  })

  it('stays empty for a picture that the room gives up while the tile waits', async () => {
    opened(svgAddress(`${HONEST}<!-- tile, slow -->`))
    await act(async () => {
      await stoodIn.standsApart(1)
      stoodIn.clock.goesOn(ASK_MS)
      await stoodIn.clock.turn()
    })
    expect(shown()).toBeUndefined()
    expect(saysItDraws()).toBeUndefined()
  })

  it('stands empty at once, and says nothing of drawing, for a picture that a room gave up before the window opened', async () => {
    const slow = svgAddress(`${HONEST}<!-- tile, given up before -->`)
    await givenUpByARoom(slow)
    await act(async () => opened(slow))
    expect(shown()).toBeUndefined()
    expect(saysItDraws()).toBeUndefined()
  })

  it('tells an export that is made meanwhile nothing of a picture that a room gave up before the window opened: the tile stands empty, and the file says nothing', async () => {
    const slow = svgAddress(`${HONEST}<!-- tile beside an export, given up before -->`)
    await givenUpByARoom(slow)
    const file = anExportUnderWay()
    await act(async () => opened(slow))
    expect(shown()).toBeUndefined()
    expect(await file.made()).toBe('')
  })

  it('tells an export that is made meanwhile nothing of a picture that the room gives up while the tile waits', async () => {
    const file = anExportUnderWay()
    opened(svgAddress(`${HONEST}<!-- tile beside an export, slow -->`))
    await act(async () => {
      await stoodIn.standsApart(1)
      stoodIn.clock.goesOn(ASK_MS)
      await stoodIn.clock.turn()
    })
    expect(shown()).toBeUndefined()
    expect(await file.made()).toBe('')
  })

  it('shows the picture as it came, as before, where no frame stands apart', async () => {
    const address = svgAddress(`${HONEST}<!-- tile, no frame -->`)
    opened(address)
    await act(async () => {
      await stoodIn.noneStandsApart()
      await stoodIn.clock.turn()
    })
    expect(shown()).toBe(address)
  })

  it('lets its ask go when the window closes: the room is taken out', async () => {
    opened(svgAddress(`${HONEST}<!-- tile, closed -->`))
    await act(async () => {
      await stoodIn.standsApart(1)
    })
    await act(async () => {
      useUI.setState({ dialog: null })
      await stoodIn.clock.turn()
    })
    expect(stoodIn.rooms[0].takenOut).toBe(1)
  })
})

describe('the window "My shapes"', () => {
  it('says under its title what it holds and which keys work it: how a press adds a shape is said by each tile at a rest', () => {
    opened(svgAddress(`${HONEST}<!-- under the title -->`))
    expect(document.querySelector('.k-dialog__desc')?.textContent).toBe('Drawings, figures, pictures and files of your own. With the keys: the arrow keys and Tab move between them, Enter adds one in the middle, Esc closes.')
    expect(document.querySelector('.my-shapes__add')?.getAttribute('title')).toMatch(/^Press, then press the drawing where /)
  })
})
