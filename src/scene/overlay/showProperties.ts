import { useUI } from '../../store/uiStore'
import { keepKeyboard, SHOWN } from './keepKeyboard'

/**
 * "Show its properties", done here: what the Build view's "Edit what it does in a run" does, for the views in
 * which that command cannot run (Story, Simulate, Observe: it is Build's own, docs/design/ai-factory-spec.md,
 * 8.8): Observe's command and the doors of other parts lead to a shape's run properties by it. The interface, the Design tab and
 * the properties panel are shown, whichever of them was put away, and the keyboard goes to the first row of
 * "In a run" for the selection, with that section unfolded first when it was folded. That brings the row into
 * view when the panel was scrolled away from it, and Esc hands the keyboard back to the stage.
 *
 * The rows are the Build view's and are in the properties panel in every view. Where that view has brought no
 * rows, the keyboard goes to the first control of the properties panel instead: the top of the properties.
 *
 * "More canvas properties…" is done here too, the same way: nothing stays selected, so that the panel is the
 * diagram's, and the keyboard goes to the canvas's colour, the first of the canvas's own properties, with "Look
 * of the diagram" unfolded first where AI factory keeps them under that title. The shape theme stands before
 * them, and in a small window the keyboard on it would leave every property of the canvas under the window's
 * edge. So would the browser's own scroll for the colour, the smallest one, which leaves a control that takes
 * the keyboard last in view: the colour's field is brought to the top of what the panel shows, with the
 * canvas's properties after it. On that field Enter opens the palette and changes nothing.
 *
 * **The place is found by marks that other modules own**, and none of them is this module's to change. A
 * rename on their side shows only in the running app (the unit tests draw the panel by hand): the entry would
 * still show the panel and would leave the keyboard where it was.
 *
 * | Mark | Whose | What it is |
 * |---|---|---|
 * | `.side` | the side panel, src/ui/SidePanel.tsx | the panel the tabs are in |
 * | `.insp` | the properties panel, src/ui/Inspector.tsx | the Design tab's properties |
 * | `[data-build-run]` | the Build view, src/ui/factory/build/panel/ (ShapeRunSections, ConnectorRunSections, FactorySections) | the rows of "In a run"; Build's own `editRunFields` and Story's step editor find them by it too |
 * | `.k-section`, `.k-section__toggle[aria-expanded]`, `.k-section__body[hidden]` | the kit, src/ui/kit/Layout.tsx | a section that folds, its title and its rows |
 * | `[data-k-control]` | the kit, src/ui/kit/focus.ts | a control whose focus the kit gives up after a click |
 * | `.k-field` | the kit, src/ui/kit/Layout.tsx | a field of the panel with its title |
 * | `[aria-label]` that begins "Canvas colour" | the Design tab, src/ui/inspector/DiagramSections.tsx (the field's name), and the kit, src/ui/kit/ColorField.tsx (the name comes first, then the colour) | the canvas's colour field |
 *
 * As with any control, a button that got the keyboard this way after a click of the mouse would give it up
 * again when the click is over (the kit's rule for focus a pointer gave, ui/kit/focus.ts). `keepKeyboard`
 * looks at the control once more when that moment has passed and gives it the keyboard back, so that a choice
 * made with the mouse ends where one made with the arrows and Enter does.
 */

/** The Build view's rows of "In a run", in the side panel. */
const RUN_ROWS = '.side [data-build-run]'
/** The properties panel. */
const PANEL = '.side .insp'
/** What can take the keyboard, as the Build view's command has it. */
const CONTROLS = 'input, select, textarea, button, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
/** The rows of a section of the panel that is folded: the kit keeps them on the page, hidden. */
const FOLDED = '.k-section__body[hidden]'
/** How many frames a panel that is on its way in is waited for: about half a second. */
const FRAMES = 30
/**
 * What the canvas's colour is called, in its one place: the Design tab's field and the field's colour picker
 * (src/ui/inspector/DiagramSections.tsx), which the kit names with the colour it has after it; the row of the
 * stage's menu (./canvasRows.tsx); the colour panel (src/ui/canvas); and the first words of the five commands'
 * titles (src/commands/defs/view.ts).
 */
export const CANVAS_COLOUR = 'Canvas colour'

/** A field of the panel with its title. */
const FIELD = '.k-field'

/** Where the keyboard is wanted. */
interface Place {
  /** The controls of the page to try, in their order. */
  controls: () => HTMLElement[]
  /** The field that takes the keyboard is brought to the top of what the panel shows, with what follows it. */
  atTheTop?: true
}

/** The first control of each of the Build view's rows of "In a run". */
const runRows: Place = {
  controls: () => [...document.querySelectorAll<HTMLElement>(RUN_ROWS)].flatMap((row) => firstControl(row) ?? []),
}

/** The canvas's colour field, in both interfaces; none where the panel has no such field. */
const canvasColour: Place = {
  controls: () => [...document.querySelectorAll<HTMLElement>(`${PANEL} [aria-label^="${CANVAS_COLOUR}"]`)],
  atTheTop: true,
}

/** The controls of a place, in the order of the page. */
function controlsOf(place: HTMLElement): HTMLElement[] {
  return [...place.querySelectorAll<HTMLElement>(CONTROLS)].filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true',
  )
}

/**
 * The first control of a place that Tab would stop at; in a group that is walked with the arrows that is the
 * one in hand (the chosen option), not the first one drawn. When none is a tab stop, the first control.
 */
function firstControl(place: HTMLElement): HTMLElement | undefined {
  const controls = controlsOf(place)
  return controls.find((el) => el.getAttribute('tabindex') !== '-1') ?? controls[0]
}

/**
 * True when the keyboard is in the control after it was asked to take it: one that is not on the screen does
 * not. Then it is kept there through the end of the click that asked, if a click did (keepKeyboard.ts).
 */
function take(control: HTMLElement): boolean {
  control.focus(SHOWN)
  if (document.activeElement !== control) return false
  keepKeyboard(control)
  return true
}

/**
 * Unfolds the sections of the panel a control is inside, the innermost first, by their titles. A title is asked
 * once: asked a second time it would fold its section again. True when one was asked now.
 */
function unfold(control: HTMLElement, asked: Set<Element>): boolean {
  let unfolded = false
  for (let rows = control.closest<HTMLElement>(FOLDED); rows; rows = rows.parentElement?.closest<HTMLElement>(FOLDED) ?? null) {
    const title = rows.closest('.k-section')?.querySelector<HTMLElement>('.k-section__toggle[aria-expanded="false"]')
    if (!title || asked.has(title)) continue
    asked.add(title)
    title.click()
    unfolded = true
  }
  return unfolded
}

/** What one try came to: the keyboard is there, or it may be there a frame from now. */
type Try = 'there' | 'wait'

/** The first of the controls that takes the keyboard; null when none of them is on the page. */
function tryPlaces(controls: HTMLElement[], asked: Set<Element>): Try | null {
  for (const control of controls) {
    const unfolded = unfold(control, asked)
    if (take(control)) return 'there'
    // Its section is still unfolding: this is the place, a frame from now.
    if (unfolded) return 'wait'
  }
  return controls.length > 0 ? 'wait' : null
}

/** The first control of the properties panel that Tab would stop at and that takes the keyboard. */
function tryPanel(): Try {
  for (const panel of document.querySelectorAll<HTMLElement>(PANEL)) {
    const stops = controlsOf(panel).filter((el) => el.getAttribute('tabindex') !== '-1')
    if (stops.some(take)) return 'there'
  }
  return 'wait'
}

/**
 * Tries now, and then once a frame for as long as nothing takes the keyboard: the tab or the panel may have
 * been asked for a moment ago and not be drawn yet. Gives up when the keyboard has gone somewhere of its own
 * in the meantime: the person is doing something else.
 */
function focusProperties(place: Place, from: Element | null, asked: Set<Element>, frames: number): void {
  const active = document.activeElement
  if (active !== null && active !== from && active !== document.body) return
  if ((tryPlaces(place.controls(), asked) ?? tryPanel()) === 'there') {
    if (place.atTheTop) fieldToTheTop()
    return
  }
  if (frames > 0) onNextFrame(() => focusProperties(place, from, asked, frames - 1))
}

/** Brings the field that has the keyboard, with its title, to the top of what the panel shows. */
function fieldToTheTop(): void {
  const control = document.activeElement
  ;(control?.closest(FIELD) ?? control)?.scrollIntoView({ block: 'start' })
}

/** On the page's next frame, where the page has frames. */
function onNextFrame(run: () => void): void {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
}

/** Shows the interface, the Design tab and the properties panel, whichever of them was put away. */
function showPanel(): void {
  const ui = useUI.getState()
  if (!ui.showUI) ui.setShowUI(true)
  if (ui.sidePanel !== 'design') ui.setSidePanel('design')
  if (!ui.panels.inspector) ui.togglePanel('inspector')
}

/** Shows the properties of what is selected and puts the keyboard in the first row of "In a run". */
export function showProperties(): void {
  showPanel()
  if (typeof document === 'undefined') return
  focusProperties(runRows, document.activeElement, new Set(), FRAMES)
}

/**
 * Shows the properties of what is selected and puts the keyboard in a row of them that its owner names by a
 * class of its own, with the row's section unfolded first when it was folded. The row is brought to the top of
 * what the panel shows, whole, with what follows it.
 */
export function showPropertiesRow(rowClass: string): void {
  showPanel()
  if (typeof document === 'undefined') return
  const row: Place = {
    controls: () => [...document.querySelectorAll<HTMLElement>(`${PANEL} .${rowClass}`)].flatMap((el) => firstControl(el) ?? []),
    atTheTop: true,
  }
  focusProperties(row, document.activeElement, new Set(), FRAMES)
}

/**
 * Shows the canvas's properties: nothing selected, the panel shown, and the keyboard on the canvas's colour
 * (on the first control of the panel, where it has no such field).
 */
export function showCanvasProperties(): void {
  useUI.getState().clearSelection()
  showPanel()
  if (typeof document === 'undefined') return
  const from = document.activeElement
  // From the next frame on: until the panel is drawn for the diagram its controls are those of what was selected.
  onNextFrame(() => focusProperties(canvasColour, from, new Set(), FRAMES))
}
