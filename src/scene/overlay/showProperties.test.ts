// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { showCanvasProperties, showProperties } from './showProperties'

/**
 * "Show its properties" where the Build view's command cannot run: the panel is shown and the keyboard goes to
 * the first row of "In a run", as that command has it. The side panel here is drawn by hand, with the marks and
 * the ways of hiding the app's own has: a tab that is not showing and the rows of a folded section are
 * `hidden`, the rows of "In a run" carry `data-build-run`, and a section's title folds and unfolds it when it is
 * clicked, which shows on the page a moment later (when React has drawn it).
 */

const ui = () => useUI.getState()

/** What the page is asked to do on its next frame, and what is drawn before that frame. */
let frames: FrameRequestCallback[] = []
let drawing: Array<() => void> = []

function draw(): void {
  for (const change of drawing.splice(0)) change()
}

/** The next frame, with what was waiting to be drawn on the page by then (unless that is held back). */
function nextFrame(drawn = true): boolean {
  if (drawn) draw()
  const due = frames
  frames = []
  for (const run of due) run(0)
  return due.length > 0
}

interface Side {
  tab: HTMLElement
  fold: HTMLButtonElement
  body: HTMLElement
  rows: HTMLElement
  agent: HTMLButtonElement
  code: HTMLButtonElement
  atOnce: HTMLInputElement
  look: HTMLButtonElement
  /** How many times the title of "In a run" was clicked. */
  clicks: () => number
  /** Folds "In a run", as a person does. */
  folded: () => void
}

/** The side panel with one shape selected: "In a run" (who does the work, how many at once), then "Look". */
function side(): Side {
  document.body.innerHTML = `
    <div class="side">
      <div class="side__panel" id="design">
        <section class="insp">
          <div class="insp__scroll"><div class="insp__body">
            <section class="k-section">
              <button id="fold" class="k-section__toggle" aria-expanded="true">In a run</button>
              <div id="body" class="k-section__body">
                <div id="rows" class="bf-rows" data-build-run="">
                  <div role="radiogroup">
                    <button id="agent" tabindex="-1">An agent</button>
                    <button id="code" tabindex="0">Code</button>
                    <button id="person" tabindex="-1">A person</button>
                  </div>
                  <input id="at-once" aria-label="At once" />
                </div>
              </div>
            </section>
            <section class="k-section"><button id="look" class="k-section__toggle" aria-expanded="false">Look</button></section>
          </div></div>
        </section>
      </div>
    </div>`
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const fold = el<HTMLButtonElement>('fold')
  const body = el('body')
  let clicks = 0
  fold.addEventListener('click', () => {
    clicks += 1
    const open = fold.getAttribute('aria-expanded') !== 'true'
    drawing.push(() => {
      fold.setAttribute('aria-expanded', String(open))
      body.hidden = !open
    })
  })
  return {
    tab: el('design'),
    fold,
    body,
    rows: el('rows'),
    agent: el('agent'),
    code: el('code'),
    atOnce: el('at-once'),
    look: el('look'),
    clicks: () => clicks,
    folded: () => {
      fold.click()
      draw()
      clicks = 0
    },
  }
}

beforeEach(() => {
  frames = []
  drawing = []
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
  useUI.setState({ appMode: 'factory', factoryView: 'story', showUI: true, sidePanel: 'design', panels: { layers: true, inspector: true } })
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('what is shown', () => {
  it('shows the interface, the Design tab and the properties panel, whichever was put away', () => {
    side()
    useUI.setState({ showUI: false, sidePanel: 'agent', panels: { layers: false, inspector: false } })
    showProperties()
    expect(ui().showUI).toBe(true)
    expect(ui().sidePanel).toBe('design')
    expect(ui().panels).toEqual({ layers: false, inspector: true })
  })

  it('changes nothing of it when all of it is showing', () => {
    side()
    const before = { showUI: ui().showUI, sidePanel: ui().sidePanel, panels: ui().panels }
    showProperties()
    expect({ showUI: ui().showUI, sidePanel: ui().sidePanel, panels: ui().panels }).toEqual(before)
    // In particular the panel is not toggled away.
    expect(ui().panels.inspector).toBe(true)
  })
})

describe('where the keyboard goes', () => {
  it('goes to the first row of "In a run", to the control Tab would stop at', () => {
    const { code, clicks } = side()
    showProperties()
    // Of a group walked with the arrows, the choice in hand, not the first one drawn.
    expect(document.activeElement).toBe(code)
    // Nothing is waited for once it is there, and an open section is left open.
    expect(frames).toHaveLength(0)
    expect(clicks()).toBe(0)
  })

  it('takes the first control when Tab would stop at none', () => {
    const { rows, agent, code } = side()
    code.tabIndex = -1
    rows.querySelector('input')?.remove()
    showProperties()
    expect(document.activeElement).toBe(agent)
  })

  it('passes over a control that is switched off, and one that is hidden from a screen reader', () => {
    const { code, atOnce } = side()
    code.disabled = true
    showProperties()
    expect(document.activeElement).toBe(atOnce)
    code.disabled = false
    code.setAttribute('aria-hidden', 'true')
    atOnce.blur()
    showProperties()
    expect(document.activeElement).toBe(atOnce)
  })

  it('takes the rows of the properties panel, not the same rows elsewhere on the screen', () => {
    // The floating selection toolbar has rows of "In a run" too, before the side panel in the document.
    const { code } = side()
    const bar = document.createElement('div')
    bar.innerHTML = '<div data-build-run=""><button id="quick">Code</button></div>'
    document.body.prepend(bar)
    showProperties()
    expect(document.activeElement).toBe(code)
  })

  it('moves on from where the keyboard was in the panel', () => {
    const { code, look } = side()
    look.focus()
    showProperties()
    expect(document.activeElement).toBe(code)
  })
})

describe('a panel that is on its way in', () => {
  it('waits for the tab to show, a frame at a time', () => {
    const { tab, code } = side()
    tab.hidden = true
    useUI.setState({ sidePanel: 'agent' })
    showProperties()
    expect(document.activeElement).toBe(document.body)
    expect(nextFrame()).toBe(true)
    expect(document.activeElement).toBe(document.body)
    // The tab is drawn.
    tab.hidden = false
    expect(nextFrame()).toBe(true)
    expect(document.activeElement).toBe(code)
    expect(nextFrame()).toBe(false)
  })

  it('waits for a panel that is not there yet', () => {
    document.body.innerHTML = '<div class="side"></div>'
    useUI.setState({ panels: { layers: true, inspector: false } })
    showProperties()
    expect(nextFrame()).toBe(true)
    const { code } = side()
    expect(nextFrame()).toBe(true)
    expect(document.activeElement).toBe(code)
  })

  it('stops waiting after about half a second', () => {
    const { tab } = side()
    tab.hidden = true
    showProperties()
    let waited = 0
    while (nextFrame()) waited += 1
    expect(waited).toBe(30)
    // Too late now: the keyboard is not taken out of the blue.
    tab.hidden = false
    expect(nextFrame()).toBe(false)
    expect(document.activeElement).toBe(document.body)
  })

  it('leaves the keyboard alone when it has gone somewhere else in the meantime', () => {
    const { tab } = side()
    tab.hidden = true
    showProperties()
    const elsewhere = document.createElement('textarea')
    document.body.append(elsewhere)
    elsewhere.focus()
    tab.hidden = false
    expect(nextFrame()).toBe(true)
    expect(document.activeElement).toBe(elsewhere)
    expect(nextFrame()).toBe(false)
  })
})

describe('"In a run" folded', () => {
  it('unfolds it by its title, and takes the first row once that is drawn', () => {
    const { fold, body, code, clicks, folded } = side()
    folded()
    expect(body.hidden).toBe(true)
    showProperties()
    expect(clicks()).toBe(1)
    // Asked for, and not on the page yet.
    expect(document.activeElement).toBe(document.body)
    expect(nextFrame()).toBe(true)
    expect(fold.getAttribute('aria-expanded')).toBe('true')
    expect(body.hidden).toBe(false)
    expect(document.activeElement).toBe(code)
    expect(clicks()).toBe(1)
    expect(nextFrame()).toBe(false)
  })

  it('asks the title once: a section that is slow to open is not folded again', () => {
    const { code, clicks, folded } = side()
    folded()
    showProperties()
    // Two frames pass before the page is drawn.
    expect(nextFrame(false)).toBe(true)
    expect(nextFrame(false)).toBe(true)
    expect(clicks()).toBe(1)
    expect(nextFrame()).toBe(true)
    expect(document.activeElement).toBe(code)
    expect(clicks()).toBe(1)
  })

  it('unfolds it behind a tab that is not showing too, and waits for both', () => {
    const { tab, body, code, folded } = side()
    folded()
    tab.hidden = true
    showProperties()
    expect(nextFrame()).toBe(true)
    expect(body.hidden).toBe(false)
    expect(document.activeElement).toBe(document.body)
    tab.hidden = false
    expect(nextFrame()).toBe(true)
    expect(document.activeElement).toBe(code)
  })
})

describe('with no row to take the keyboard', () => {
  it('goes to the first control of the properties when the Build view has brought no rows', () => {
    const { rows, fold, clicks } = side()
    rows.replaceWith(Object.assign(document.createElement('p'), { textContent: 'Run properties come with the Build view.' }))
    showProperties()
    // The title of the first section: the top of the properties. It is not clicked.
    expect(document.activeElement).toBe(fold)
    expect(clicks()).toBe(0)
    expect(frames).toHaveLength(0)
  })

  it('passes over a section that does not apply to the selection, and a control Tab would not stop at', () => {
    const { rows, fold, look } = side()
    rows.remove()
    // As the panel hides it: mounted, and taking no room.
    fold.closest('section')!.style.display = 'none'
    look.before(Object.assign(document.createElement('button'), { tabIndex: -1, textContent: 'An option not in hand' }))
    showProperties()
    expect(document.activeElement).toBe(look)
  })

  it('waits for the panel when that is not on the page yet', () => {
    const { rows, tab, fold } = side()
    rows.remove()
    tab.hidden = true
    showProperties()
    expect(document.activeElement).toBe(document.body)
    tab.hidden = false
    expect(nextFrame()).toBe(true)
    expect(document.activeElement).toBe(fold)
  })
})

describe('beside the Build view’s own command', () => {
  /** Where each of the two leaves the keyboard on the same panel, drawn afresh for each. */
  async function both(arrange: (side: Side) => void): Promise<{ theirs: string | undefined; ours: string | undefined; open: boolean[] }> {
    const { editRunFields } = await import('../../ui/factory/build/actions')
    const open: boolean[] = []
    const land = (run: () => void) => {
      const drawn = side()
      arrange(drawn)
      run()
      while (nextFrame()) {
        /* until nothing is waited for */
      }
      open.push(!drawn.body.hidden)
      return document.activeElement?.id
    }
    return { theirs: land(() => editRunFields()), ours: land(showProperties), open }
  }

  it('puts the keyboard where "Edit what it does in a run" puts it', async () => {
    expect(await both(() => {})).toEqual({ theirs: 'code', ours: 'code', open: [true, true] })
  })

  it('does so with a field first', async () => {
    expect(await both(({ rows, atOnce }) => rows.prepend(atOnce))).toEqual({ theirs: 'at-once', ours: 'at-once', open: [true, true] })
  })

  it('does so with "In a run" folded: both unfold it', async () => {
    expect(await both(({ folded }) => folded())).toEqual({ theirs: 'code', ours: 'code', open: [true, true] })
  })

  it('does so with the Design tab on its way in', async () => {
    const arrange = ({ tab }: Side) => {
      tab.hidden = true
      drawing.push(() => {
        tab.hidden = false
      })
    }
    expect(await both(arrange)).toEqual({ theirs: 'code', ours: 'code', open: [true, true] })
  })
})

describe('“More canvas properties…”', () => {
  /**
   * The Design tab as AI factory draws it for the diagram: the Build view's part, then "Look of the diagram"
   * with the shape theme and the canvas, folded or open. While a shape is selected the section is there with
   * nothing in it, and the panel's first controls are that shape's. The canvas's colour is the kit's colour
   * field, which says its name first and then the colour it has.
   */
  const LOOK = '<button id="theme">Shape theme</button><button id="colour" aria-label="Canvas colour: Blueprint, #0F2440"></button><input id="grid" aria-label="Grid size" />'
  function designTab({ folded, selected = false }: { folded: boolean; selected?: boolean }) {
    document.body.innerHTML = `
      <div class="side"><section class="insp">
        <section class="k-section">
          <h3 class="k-section__title"><button id="first" class="k-section__toggle" aria-expanded="true">${selected ? 'Shape' : 'Diagram'}</button></h3>
        </section>
        <section class="k-section">
          <h3 class="k-section__title"><button id="look" class="k-section__toggle" aria-expanded="${!folded}"><span class="k-section__name">Look of the diagram</span></button></h3>
          <div id="rows" class="k-section__body" ${folded ? 'hidden' : ''}>${selected ? '' : LOOK}</div>
        </section>
      </section></div>`
    const look = document.getElementById('look') as HTMLButtonElement
    const rows = document.getElementById('rows') as HTMLElement
    look.addEventListener('click', () => {
      drawing.push(() => {
        look.setAttribute('aria-expanded', 'true')
        rows.hidden = false
      })
    })
    return { first: document.getElementById('first'), colour: () => document.getElementById('colour'), rows, LOOK }
  }

  /** What was brought to the top of what the panel shows, by its id. jsdom lays nothing out and has no scrolling. */
  let broughtToTheTop: string[]
  beforeEach(() => {
    broughtToTheTop = []
    Element.prototype.scrollIntoView = function (this: Element, how?: boolean | ScrollIntoViewOptions) {
      if (typeof how === 'object' && how.block === 'start') broughtToTheTop.push(this.id)
    }
  })

  it('leaves nothing selected, and shows the interface, the Design tab and the properties', () => {
    designTab({ folded: false })
    useUI.setState({ selection: { nodeIds: ['n1'], edgeIds: [] }, showUI: false, sidePanel: 'agent', panels: { layers: true, inspector: false } })
    showCanvasProperties()
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect([ui().showUI, ui().sidePanel, ui().panels.inspector]).toEqual([true, 'design', true])
  })

  it('puts the keyboard on the canvas’s colour, the first of its own properties, past the shape theme', () => {
    const { colour } = designTab({ folded: false })
    showCanvasProperties()
    nextFrame()
    expect(document.activeElement).toBe(colour())
  })

  it('unfolds “Look of the diagram” by its title first, and takes the canvas’s colour once that is drawn', () => {
    const { colour } = designTab({ folded: true })
    showCanvasProperties()
    nextFrame()
    expect(document.activeElement).toBe(document.body)
    nextFrame()
    expect(document.activeElement).toBe(colour())
  })

  it('waits for the panel to be drawn for the diagram: a control of the shape that was selected is not taken', () => {
    const { first, rows, colour, LOOK } = designTab({ folded: false, selected: true })
    showCanvasProperties()
    expect(document.activeElement).toBe(document.body)
    // The panel is drawn anew for the diagram before the next frame.
    first!.textContent = 'Diagram'
    rows.innerHTML = LOOK
    nextFrame()
    expect(document.activeElement).toBe(colour())
  })

  it('goes to the canvas’s colour where the panel has no such section and the properties lead it (Basic)', () => {
    document.body.innerHTML =
      '<div class="side"><section class="insp"><button id="theme">Shape theme</button><button id="colour" aria-label="Canvas colour: Paper, #F3F5F9"></button></section></div>'
    showCanvasProperties()
    nextFrame()
    expect(document.activeElement).toBe(document.getElementById('colour'))
  })

  it('brings the canvas’s colour with its title to the top of what the panel shows: the properties after it are in view', () => {
    document.body.innerHTML = `<div class="side"><section class="insp"><button id="theme">Shape theme</button>
      <div id="background" class="k-field"><span class="k-field__label">Background</span>
        <button id="colour" aria-label="Canvas colour: Paper, #F3F5F9"></button></div>
      <input aria-label="Grid size" /></section></div>`
    showCanvasProperties()
    nextFrame()
    expect(broughtToTheTop).toEqual(['background'])
  })

  it('leaves a row of “In a run” where the browser brought it', () => {
    document.body.innerHTML = '<div class="side"><section class="insp"><div id="row" class="k-field" data-build-run><input id="first" /></div></section></div>'
    showProperties()
    expect([document.activeElement?.id, broughtToTheTop]).toEqual(['first', []])
  })

  it('goes to the first control of the properties where the panel has no field for the canvas’s colour', () => {
    document.body.innerHTML = '<div class="side"><section class="insp"><button id="theme">Shape theme</button><input aria-label="Grid size" /></section></div>'
    showCanvasProperties()
    nextFrame()
    expect(document.activeElement).toBe(document.getElementById('theme'))
  })
})
