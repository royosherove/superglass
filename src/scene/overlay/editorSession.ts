import { NO_AMOUNT } from '../../commands/defs/sankeyWords'
import { passesOverEnter } from '../../commands/palette/enterPassed'
import { chordFromEvent, commandsForChord, isEnabled, typedWithAltGr } from '../../commands/registry'
import { getRoutes } from '../../geometry/routing'
import { backgroundOf } from '../../model/backgroundOf'
import { nodeBaseY } from '../../model/geometry'
import { connectorTextSize } from '../../model/textSize'
import type { Color, NodeItem } from '../../model/types'
import { apartOnStage } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { EditingTarget } from '../../store/uiStore'
import { isImeKey } from '../../ui/kit/chord'
import { bridge, stageOnPage, worldToScreen } from '../bridge'
import { stageContent } from '../diagramTransition'
import { loopsStandArched } from '../homeLoops/arched'
import { homeLoopTextSize } from '../homeLoops/labelPlace'
import { homeLoopLabelSpot, homeLoopTextBlock, plateOfBlock } from '../homeLoops/labelsDrawn'
import { useVisuals } from '../interaction/visuals'
import { nameOnPlate } from '../names'
import { wordsStayWhole } from '../nodes/labelText'
import { NOTHING_TYPED, useNameTyped } from '../nodes/nameTyped'
import type { WheelLike } from '../stage/input'
import { drawnAtRest } from '../stage/Rig'
import { amountFrame, amountRefused } from './amountField'
import { cleanLabel, commitLabel, currentLabel, justCreatedText, justMade, keepLabel, takeBackCreation, wouldRemove } from './labelCommit'
import { edgeLabelFrame, lineLabelFrame, nodeLabelFrame } from './labelFrame'
import type { LabelFrame } from './labelFrame'
import { editorMetrics, placeLabel } from './labelPlacement'
import type { EditorBox, Placement, Projector } from './labelPlacement'
import { fieldOnPlate } from './namePlateField'
import type { PlateField } from './namePlateField'
import { findCanvasHost, isPressHeld } from './stageDom'
import { INKED, INKS_LAYER, sameInks, typedInks } from './typedInks'
import type { TypedSpan } from './typedInks'

/**
 * Everything the inline label editor does once its field is on the page: keep it on the label, take the keys,
 * and write the text to the document when the edit ends. Plain DOM, so none of it re-renders anything.
 *
 * WHERE IT STANDS: on the label; and for the name of a shape that the 3D view shows on a plate beside the shape as
 * the field opens, over that plate (namePlateField.ts), by the shape until it closes.
 *
 * WAYS OUT (all of them keep what was typed, as in Miro and Figma)
 *   Enter, Escape, Tab          commit and close
 *   a press anywhere else       commit at once, close when the press has been delivered
 *   losing focus                commit and close (but not when it is the whole window that lost focus)
 *   `useUI.editing` changed     commit; the field is already on its way out
 *   an export starts            commit and close
 *   a diagram swap starts       commit and close (a shape exploding into its diagram, or collapsing back)
 *
 * A field that nobody typed in writes nothing, whichever way it is left: a name that the drawing was given
 * meanwhile stands. (The field goes on showing the letters it opened with.)
 *
 * Escape never takes a shape's name away: where the field was emptied it closes on the name the shape last had
 * (Enter is the key that leaves a shape unnamed). A free text and a connector's text end emptied as with any key.
 *
 * THE AMOUNT OF A BAND OF A SANKEY is a number, and the ways out differ for it: Enter and Tab write it, and where
 * what stands in the field is no amount they keep the field open and say why under it; Escape changes nothing;
 * every other way out writes a number and leaves a text that is none. Nothing is kept while it is typed.
 *
 * The name of a shape that was only just laid opens by itself: nobody asked to change it. While it is as it
 * opened (nothing typed, the whole of it still selected) the key that opens the list of commands is no letter of
 * it: the name stays and the list opens, so that shape after shape is added with no key between. Once something
 * is typed or the caret is moved that key is a letter, as in every other name. In the simple UI the first plain
 * Enter in such a name, where a list's Enter laid the shape, is passed over once: the name stays open and the foot
 * line says so (`passesOverEnter` of src/commands/palette/enterPassed.ts).
 *
 * A free-text shape that was only just dropped and whose first edit is walked away from with nothing typed
 * (Enter, Escape, Tab, or a press on the stage) is taken back, together with the step that created it: nobody
 * wants a shape that says "Text". Reaching for a control first is not walking away: a press on a panel or a bar
 * ends the edit and leaves the shape, selected, to be styled and then typed in. Nor is a press on one of the
 * shape's own connection dots, which pulls a line from it. Nor is dropping the next one while the shape is still
 * armed (Shift held to drop several): each of those stays.
 *
 * WHILE IT IS OPEN the text typed so far is kept in the document (without an undo step) whenever the typing
 * pauses and when the page is hidden or left, so the autosave has it: a reload or a closed tab costs nothing.
 *
 * THE NAME OF A SHAPE THAT THE STAGE DRAWS IN MORE THAN ONE INK shows those inks while it is typed: a layer in the
 * box, over the field, holds the words of the field as stretches in their colours (typedInks.ts), and the box
 * says so, which makes the letters of the field itself clear. The field stays the one thing that is typed in.
 */

/** How long the typing must pause before the text typed so far is kept in the document. */
const KEEP_AFTER_MS = 900

/** "Find a command" (src/commands/defs/help.ts): the list of every command and shape, which "/" opens. */
const FIND_A_COMMAND = 'help.palette'

const NO_BOX: EditorBox = { width: 0, height: 0, padX: 0, padY: 0 }

/** What tells one thing that the field types from another: its kind, its id and, of a loop, the trip whose text it is. */
export function targetKey(target: EditingTarget): string {
  return target.type === 'loop' ? `loop:${target.id}:${target.trip}` : `${target.type}:${target.id}`
}

export function sameTarget(a: EditingTarget | null, b: EditingTarget): boolean {
  return a !== null && targetKey(a) === targetKey(b)
}

/**
 * Where the label being edited is right now, laid out for the text typed so far. `low` is true while the view
 * is so near level that names stand up (LabelEditor says so on the field, as the scene's labels are told).
 */
function frameOf(target: EditingTarget, text: string, low: boolean): LabelFrame | null {
  const doc = apartOnStage(useDoc.getState().doc)
  if (target.type === 'node') {
    const node = doc.nodes[target.id]
    return node ? nodeLabelFrame(doc, node, { text, in3d: useUI.getState().viewMode === '3d', low }) : null
  }
  if (target.type === 'amount') return amountFrame(doc, target.id)
  if (target.type === 'loop') {
    const ui = useUI.getState()
    const fontSize = homeLoopTextSize(doc.settings)
    // The field stands where the text typed so far is drawn: clear of the arrowheads of its loop, as the stage has it.
    const at = homeLoopLabelSpot(doc, ui.shownNodeIds, loopsStandArched(ui.viewMode), target.id, target.trip, plateOfBlock(homeLoopTextBlock(text, fontSize)))
    return at ? lineLabelFrame(at, fontSize) : null
  }
  const route = getRoutes(doc).get(target.id)
  return route ? edgeLabelFrame(route, connectorTextSize(doc.edges[target.id], doc.settings)) : null
}

/**
 * The field of a shape's name that the 3D view shows on a plate at this moment: it opens over the plate, where the
 * name is read, and not where the name lies in the drawing. Null for every other text.
 */
function plateFieldOf(target: EditingTarget, text: string, low: boolean): PlateField | null {
  if (target.type !== 'node' || useUI.getState().viewMode !== '3d') return null
  const [plate, stage, frame] = [nameOnPlate(target.id), stageOnPage(), frameOf(target, text, low)]
  if (!plate || !stage || !frame) return null
  const { doc } = useDoc.getState()
  const node = doc.nodes[target.id]
  return fieldOnPlate({ ...plate, box: { ...plate.box, ...stage.toPage(plate.box.x, plate.box.y) } }, node, nodeBaseY(doc, node), frame.fontSize, worldToScreen)
}

/** A stretch of the layer of the inks: its letters as text, in its colour. */
function spanOf({ text, colour }: TypedSpan): HTMLSpanElement {
  const span = document.createElement('span')
  span.textContent = text
  span.style.color = colour
  return span
}

function px(value: number): string {
  return `${Math.round(value * 100) / 100}px`
}

/**
 * Where a point of the diagram is on screen as the stage draws it right now; and, while the camera is on its way
 * somewhere, where it will be once the camera is there (`drawnAtRest`): the field of a shape that was just
 * dropped opens where the shape will rest, and stands still while the camera arrives. While a diagram bursts
 * open or shrinks away, everything on the stage is scaled about the middle of the diagram (`stageContent`); a
 * field opened in that moment rides along with its shape instead of waiting where the shape will end up.
 */
const project: Projector = (p) => {
  const { scale, centre } = stageContent
  if (scale === 1) return (drawnAtRest() ?? worldToScreen)(p)
  return worldToScreen({
    x: centre.x + (p.x - centre.x) * scale,
    y: centre.y + (p.y - centre.y) * scale,
    z: centre.z + (p.z - centre.z) * scale,
  })
}

/**
 * Runs one edit of `target` in the given field (`box` wraps `input`; see LabelEditor for the markup).
 * Returns the function that ends the session without committing: every way out has committed by then.
 */
export function runEditorSession(target: EditingTarget, box: HTMLElement, input: HTMLTextAreaElement): () => void {
  /** False once the session has been torn down: timers that outlive it must not act on a later one. */
  let alive = true

  /* -------------------------------------------------------------- committing */

  let open = true
  /** The letters that the field opened with. */
  const opened = input.value
  /** What undoing this edit goes back to: the label as the drawing has it but for this edit (see `follow`). */
  let from = currentLabel(target) ?? ''
  /** The text typed so far as the document keeps it, while it is there without an undo step of its own (see `keep`). */
  let kept: string | null = null
  /** True once anything has been typed, pasted or deleted in the field. */
  let typed = false
  /** Runs `keep` once the typing has paused. */
  let keepTimer = 0
  /** Set for a free-text shape that was only just dropped: the document as it was before. */
  const fresh = justCreatedText(target)
  /** True for the name of a shape that was only just laid: it opened by itself. */
  const justLaid = justMade(target)

  /** Takes in a label that the drawing was given since by another hand: it is then what this edit began with. */
  const follow = () => {
    const now = currentLabel(target)
    if (now === null || now === (kept ?? from)) return
    from = now
    kept = null
  }
  /** What the field says: what was typed, and the label the drawing has while nobody typed. */
  const words = () => (typed || input.value !== opened ? input.value : from)
  /** Writes what has been typed as one undo step, however often it was kept along the way. */
  const record = () => {
    follow()
    commitLabel(target, words(), kept === null ? undefined : { from })
    kept = null
    from = currentLabel(target) ?? from
  }
  /** For Escape, see WAYS OUT: puts the name the shape last had back into a field that was emptied, and the amount a band has back into its field. */
  const putBackForEscape = () => {
    follow()
    const emptiedName = target.type === 'node' && cleanLabel(input.value) === '' && !wouldRemove(target, input.value)
    if (emptiedName || target.type === 'amount') input.value = from
  }
  /** Says under the field of an amount why what stands in it was not taken, or takes the sentence away. */
  const sayRefused = (refused: boolean) => {
    const says = box.querySelector('.so-editor__says')
    if (says) says.textContent = refused ? NO_AMOUNT : ''
    if (refused) input.setAttribute('aria-invalid', 'true')
    else input.removeAttribute('aria-invalid')
  }
  /** Keeps what has been typed so far in the document, for the autosave. The edit goes on. */
  const keep = () => {
    if (!open) return
    follow()
    if (keepLabel(target, words())) kept = currentLabel(target)
  }
  /**
   * Ends the edit in the document. Once: after this the edit is over, whatever happens to the field.
   * `walkedAway` says the way out was one that gives the text up when nothing was typed: a key that ends the
   * edit, or a press on the stage.
   */
  const commit = (walkedAway = false) => {
    if (!open) return
    open = false
    window.clearTimeout(keepTimer)
    if (fresh) {
      // Emptied, the shape would be removed anyway; untouched, it goes only when it was walked away from, and
      // never while more of its kind are being dropped. Either way it goes as it came, leaving nothing to undo.
      const emptied = cleanLabel(words()) === ''
      const given = !typed && walkedAway && useUI.getState().tool !== 'place'
      if ((emptied || given) && takeBackCreation(target, fresh)) return
    }
    record()
  }
  /** Commits and takes the field away. */
  const close = (walkedAway = false) => {
    commit(walkedAway)
    if (sameTarget(useUI.getState().editing, target)) useUI.getState().setEditing(null)
  }
  const unsubscribe = useUI.subscribe((state, prev) => {
    if (!sameTarget(state.editing, target)) commit()
    else if (state.exporting && !prev.exporting) close()
    // The swap is announced before it happens, which is the last moment the item being edited is still in the
    // open diagram. Afterwards the text would have nowhere to go.
    else if (state.diagramTransition && !prev.diagramTransition) close()
  })

  /* ------------------------------------------------------------------- focus */

  const focusAll = () => {
    input.focus({ preventScroll: true })
    input.select()
  }
  focusAll()
  // Opened by a press that is still down: the mouse-down that follows it would take the focus away again
  // or drop the caret into the text. Sit that press out, then select everything as promised.
  let opening = isPressHeld()
  const onRelease = () => {
    window.removeEventListener('pointerup', onRelease, true)
    window.setTimeout(() => {
      opening = false
      if (alive && open) focusAll()
    }, 0)
  }
  if (opening) window.addEventListener('pointerup', onRelease, true)

  const onBlur = () => {
    // Switching to another window is not leaving the text: it is still focused when the window comes back.
    if (opening || document.activeElement === input || !document.hasFocus()) return
    close()
  }
  // The text is written at once, before anything on the stage sees the press, so the edit is its own undo step
  // and cannot be swept up in (or cancelled with) a gesture that the press starts. `editing` stays set until the
  // press has been delivered: the stage treats a press that ends an edit as just that, and does not also select
  // or drag what is under it.
  const canvasHost = findCanvasHost(box)
  const onPressElsewhere = (e: PointerEvent) => {
    if (!open || (e.target instanceof Node && box.contains(e.target))) return
    // Only a press on the stage itself walks away from the text: one on a panel or a bar is after a control,
    // and one on a connection dot of the shape itself is about to pull a line from it.
    const onOwnDot = target.type === 'node' && useVisuals.getState().hotDot?.nodeId === target.id
    commit(e.target instanceof Node && !!canvasHost?.contains(e.target) && !onOwnDot)
    window.setTimeout(() => {
      if (alive) close()
    }, 0)
  }

  /* -------------------------------------------------------------------- keys */

  /** True while the name is as the field opened it: nothing typed, the whole of it still selected. */
  const untouched = () => !typed && input.selectionStart === 0 && input.selectionEnd === input.value.length
  /** True for the key that opens the list of commands where no field has the keyboard. */
  const isTheListsKey = (e: KeyboardEvent) => commandsForChord(chordFromEvent(e))[0]?.id === FIND_A_COMMAND
  /**
   * Presses a key again on the page itself, as if no field had been in its way: the registry runs what the key
   * stands for there by its own rules (it runs nothing while single-key shortcuts are off). True when that
   * opened the list of commands.
   */
  const opensTheListOnThePage = (e: KeyboardEvent): boolean => {
    document.body.dispatchEvent(new KeyboardEvent(e.type, e))
    return useUI.getState().dialog === 'palette'
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (isImeKey(e)) {
      // An input method is composing: Enter and Escape belong to it.
      e.stopPropagation()
      return
    }
    // An amount stands on one line: Enter with Shift or Option ends it too, and starts no second line.
    const plainEnter = e.key === 'Enter' && ((!e.shiftKey && !e.altKey) || target.type === 'amount')
    if (plainEnter && justLaid && untouched() && passesOverEnter(target, input.value, e.repeat)) {
      // Kept from the field and from the app: the name stays open, whole selected, and nothing is written.
      e.preventDefault()
      e.stopPropagation()
      return
    }
    if (e.key === 'Escape' || e.key === 'Tab' || plainEnter) {
      // Stopped here, at the field: the same Enter must not reach "Options…" and open the dialog, nor Escape
      // clear the selection, nor Tab walk the focus into a panel.
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') putBackForEscape()
      else if (target.type === 'amount' && amountRefused(target.id, words())) return sayRefused(true)
      close(true)
      return
    }
    if (e.metaKey || e.ctrlKey) {
      // ⌘ / Ctrl chords go on to the registry, which leaves text fields alone except for the few commands
      // that ask to run while typing (save, export, bold…). Such a command should see the diagram as the
      // user does, with the text typed so far, so that text is written first. The field stays open.
      // (Not a text shape that is empty for the moment: writing that would remove the shape under the field.)
      const runs = !typedWithAltGr(e) && commandsForChord(chordFromEvent(e)).some((c) => c.allowInInputs && !c.passthrough && isEnabled(c))
      if (runs && open && !wouldRemove(target, words())) record()
      return
    }
    // A function key that types nothing goes on to the registry: F1 is the app's "Tutorials" (a browser would
    // open its own help otherwise) and F6 moves between the parts of the window.
    if (e.key === 'F1' || e.key === 'F6') return
    // The untouched name of a shape that was only just laid gives the list's key up (the head of this file says
    // why). The name is kept as a reach for a control keeps it: a free text that was just dropped stays, as it
    // does when Mod+K opens the list.
    if (justLaid && untouched() && isTheListsKey(e) && opensTheListOnThePage(e)) {
      e.preventDefault()
      e.stopPropagation()
      close()
      return
    }
    // Plain typing never reaches the stage's single-key shortcuts or the key of Play.
    e.stopPropagation()
  }
  const onKeyUp = (e: KeyboardEvent) => {
    if (!e.metaKey && !e.ctrlKey && e.key !== 'F1' && e.key !== 'F6') e.stopPropagation()
  }
  // Copy, cut and paste inside the field are about its text, never about shapes.
  const keepLocal = (e: Event) => e.stopPropagation()

  /* ------------------------------------------------------------------- wheel */

  // The field usually sits right under the pointer. Hand the wheel to the canvas beneath it, or zooming
  // and two-finger panning would stop working exactly where the user is looking.
  const onWheel = (e: WheelEvent & WheelLike) => {
    const canvas = bridge.root?.gl.domElement
    if (!canvas) return
    e.preventDefault()
    e.stopPropagation()
    canvas.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: e.clientX,
        clientY: e.clientY,
        screenX: e.screenX,
        screenY: e.screenY,
        deltaX: e.deltaX,
        deltaY: e.deltaY,
        deltaZ: e.deltaZ,
        deltaMode: e.deltaMode,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        // With the notches in the browsers' older words, as a wheel over a shape's card is handed on
        // (src/ui/whatIs/stageButtons.ts): a browser that is given none makes up its own, and the stage reads
        // no notch from them.
        ...{ wheelDeltaX: e.wheelDeltaX, wheelDeltaY: e.wheelDeltaY },
      }),
    )
  }

  /* --------------------------------------------------------------- placement */

  // Styles are written only when they change: this runs every frame, and most frames nothing has moved.
  const written: Record<string, string> = {}
  const write = (name: string, value: string) => {
    if (written[name] === value) return
    written[name] = value
    box.style.setProperty(name, value)
  }
  const hide = () => {
    // Not `visibility` or `display`: a hidden field would lose the focus, and with it the edit.
    write('opacity', '0')
    write('pointer-events', 'none')
  }

  /** The field over the plate that the name was read on as it opened, for as long as the view is 3D. */
  const opensOn = plateFieldOf(target, input.value, box.hasAttribute('data-low-view'))
  const overPlate = (): PlateField | null => (useUI.getState().viewMode === '3d' ? opensOn : null)
  /** Where a field of this size stands: over the plate, else on the label. */
  const placeOf = (frame: LabelFrame, size: EditorBox): Placement | null => {
    const plate = overPlate()
    if (!plate) return placeLabel(frame, project, size)
    const { doc } = useDoc.getState()
    const node = doc.nodes[target.id]
    return plate.place(node, nodeBaseY(doc, node), project, size)
  }

  /** Re-projects the label and moves the field onto it. */
  const place = () => {
    // Whether a word wider than its line stays whole is the stage's rule, and needs no camera to be said.
    write('--so-break', wordsStayWhole(input.value) ? 'normal' : 'anywhere')
    const frame = frameOf(target, input.value, box.hasAttribute('data-low-view'))
    const plate = overPlate()
    const scale = plate ? plate.scale : frame && placeLabel(frame, project, NO_BOX)?.scale
    if (!frame || !scale) return hide()

    const metrics = editorMetrics(frame, scale, plate !== null)
    write('text-align', frame.textAlign)
    write('font-size', px(metrics.fontSize))
    write('width', metrics.width === null ? 'max-content' : px(metrics.width))
    write('max-width', metrics.maxWidth === null ? 'none' : px(metrics.maxWidth))
    write('--so-wrap', frame.wrapWidth === null ? 'pre' : 'pre-wrap')
    write('--so-room', metrics.lineRoom === null ? '100%' : px(metrics.lineRoom))
    write('--so-pad-x', px(metrics.padX))
    write('--so-pad-y', px(metrics.padY))
    write('border-radius', px(metrics.radius))
    box.toggleAttribute('data-backed', frame.backed)
    // A shape's name that stands up is on a tag in the shape's own colours, whatever it is read against lying down.
    box.toggleAttribute('data-tag', frame.backed && target.type === 'node')
    box.toggleAttribute('data-cramped', metrics.cramped)

    // Only now is the box as big as it will be this frame; centre it on the text block.
    const size = { width: box.offsetWidth, height: box.offsetHeight, padX: metrics.padX, padY: metrics.padY }
    const at = placeOf(frame, size)
    const host = box.offsetParent
    if (!at || !host) return hide()
    const origin = host.getBoundingClientRect()
    const angle = Math.abs(at.angle) < 0.05 ? 0 : at.angle
    let x = at.x - origin.left - size.width / 2
    let y = at.y - origin.top - size.height / 2
    if (angle === 0) {
      // Upright text on whole pixels stays crisp.
      x = Math.round(x)
      y = Math.round(y)
    }
    write('transform', `translate(${px(x)}, ${px(y)}) rotate(${Math.round(angle * 100) / 100}deg)`)
    write('opacity', at.inView ? '1' : '0')
    write('pointer-events', at.inView && !opening ? 'auto' : 'none')
  }

  /* -------------------------------------------------------------------- inks */

  // Only the name of a shape wears inks, and only in a box that has the layer for them.
  const inksLayer = target.type === 'node' ? box.querySelector<HTMLElement>(`.${INKS_LAYER}`) : null
  /** What the inks were last asked with: they are asked anew only when one of these is another. */
  let asked: { node: NodeItem | undefined; words: string; canvas: Color; onTag: boolean } | undefined
  /** The stretches that the layer holds; null while it is empty and the field shows its own letters. */
  let shown: readonly TypedSpan[] | null = null
  /** Writes the layer, and says on the box whether it holds the words, where it would hold something else than it does. */
  const layInks = (spans: readonly TypedSpan[] | null) => {
    if (!inksLayer || sameInks(spans, shown)) return
    shown = spans
    inksLayer.replaceChildren(...(spans ?? []).map(spanOf))
    box.toggleAttribute(INKED, spans !== null)
  }
  /** Lays the words of the field in their inks where the words, the shape, the canvas or the tag have changed. */
  const showInks = () => {
    if (!inksLayer) return
    const { doc } = useDoc.getState()
    const now = { node: doc.nodes[target.id], words: input.value, canvas: backgroundOf(doc), onTag: box.hasAttribute('data-tag') }
    if (asked && asked.node === now.node && asked.words === now.words && asked.canvas === now.canvas && asked.onTag === now.onTag) return
    asked = now
    layInks(now.node ? typedInks(now.node, now.words, now.canvas, now.onTag) : null)
  }
  /** The field on its label, its words in their inks. */
  const settle = () => {
    place()
    showInks()
  }

  // Every frame for as long as the field is open: the camera or the shape may move under it at any time.
  let frameRequest = 0
  const loop = () => {
    settle()
    frameRequest = requestAnimationFrame(loop)
  }
  loop()

  // The stage lays a shape's name out while it is typed, out of sight: it is whole the moment the field closes.
  const sayTyped = () => {
    if (target.type === 'node') useNameTyped.setState({ id: target.id, words: input.value })
  }
  sayTyped()

  const onInput = () => {
    typed = true
    sayTyped()
    if (target.type === 'amount') sayRefused(false)
    // The box is sized by an invisible copy of the text (see overlay.css).
    box.dataset.value = input.value
    // Its size, and for a label that shrinks to fit its font too, have just changed. Settle them before
    // the next paint rather than on the next frame, or the field would twitch with every keystroke. The inks
    // are laid in this same call: no frame shows a letter clear and not yet written, or twice.
    settle()
    window.clearTimeout(keepTimer)
    keepTimer = window.setTimeout(keep, KEEP_AFTER_MS)
  }
  // On the window, in the capture phase: the autosave writes the document on these same events, and must find
  // the text already in it.
  const onHidden = () => {
    if (document.visibilityState === 'hidden') keep()
  }

  input.addEventListener('keydown', onKeyDown)
  input.addEventListener('keyup', onKeyUp)
  input.addEventListener('input', onInput)
  input.addEventListener('blur', onBlur)
  input.addEventListener('wheel', onWheel, { passive: false })
  for (const type of ['copy', 'cut', 'paste']) input.addEventListener(type, keepLocal)
  window.addEventListener('pointerdown', onPressElsewhere, true)
  window.addEventListener('pagehide', keep, true)
  window.addEventListener('visibilitychange', onHidden, true)

  return () => {
    alive = false
    layInks(null)
    if (target.type === 'node') useNameTyped.setState(NOTHING_TYPED)
    cancelAnimationFrame(frameRequest)
    window.clearTimeout(keepTimer)
    unsubscribe()
    input.removeEventListener('keydown', onKeyDown)
    input.removeEventListener('keyup', onKeyUp)
    input.removeEventListener('input', onInput)
    input.removeEventListener('blur', onBlur)
    input.removeEventListener('wheel', onWheel)
    for (const type of ['copy', 'cut', 'paste']) input.removeEventListener(type, keepLocal)
    window.removeEventListener('pointerdown', onPressElsewhere, true)
    window.removeEventListener('pointerup', onRelease, true)
    window.removeEventListener('pagehide', keep, true)
    window.removeEventListener('visibilitychange', onHidden, true)
  }
}
