import type { ArchDocument, Color, DocSettings, ID, SubDiagram } from './types'

/**
 * The background that a diagram is drawn on, and the page that a file or a picture lays under it for a while.
 *
 * A document says its canvas in its settings: a colour, a picture, a run from one colour into another. A diagram
 * inside a shape may say a colour of its own (`SubDiagram.background`), and is then drawn on that colour alone,
 * without the picture and the run of the document. A look of the whole drawing covers it: while the settings say a
 * look, every diagram stands on the ground of the look, and the colour stays in the file for when it is taken off.
 */

/** What the readers ask of a document: its settings, and which diagram of a shape is open. */
type OnTheStage = Pick<ArchDocument, 'settings' | 'diagrams' | 'openDiagramId'>

/** The colour that a diagram inside a shape is drawn on by its own word; nothing where it says none or a look covers it. */
function ownColour(settings: DocSettings, inside: SubDiagram | undefined): Color | undefined {
  return settings.palette === undefined ? inside?.background : undefined
}

/** The entry of the diagram of a shape that is open; nothing at the root. */
function openEntry({ diagrams, openDiagramId: id }: OnTheStage): SubDiagram | undefined {
  // An id may be any word: the drawing's own entries alone are asked.
  return id && diagrams && Object.hasOwn(diagrams, id) ? diagrams[id] : undefined
}

/** The settings without the picture and the run of the canvas. */
function inOneColour(settings: DocSettings): DocSettings {
  const { backgroundPicture: _picture, backgroundPictureTile: _tile, backgroundDirection: _direction, backgroundFrom: _from, backgroundTo: _to, ...rest } = settings
  return rest
}

/**
 * The settings that a diagram inside a shape is drawn with: those of the document, the object itself, or a copy
 * that says the diagram's own colour as the one word of its canvas.
 */
export function settingsInside(settings: DocSettings, inside: SubDiagram | undefined): DocSettings {
  const own = ownColour(settings, inside)
  return own === undefined ? settings : { ...inOneColour(settings), background: own }
}

/**
 * The settings that say the canvas of the diagram on the stage: its colour, its picture with the width of a tile,
 * and its run with the two ends. Who draws the picture or the run of the canvas asks here. They are the settings
 * of the document, the object itself, or a new object for a diagram with a colour of its own.
 */
export function canvasOf(doc: OnTheStage): DocSettings {
  return settingsInside(doc.settings, openEntry(doc))
}

/**
 * THE QUESTION OF THE BACKGROUND: the background that the diagram on the stage is drawn on. The answer is the
 * value as the file says it, letter for letter, so a selector of the store that asks here hands on a text
 * and draws again only when that text is another.
 */
export function backgroundOf(doc: OnTheStage): Color {
  return ownColour(doc.settings, openEntry(doc)) ?? doc.settings.background
}

/**
 * Whether the diagram on the stage is drawn on a colour of its own. It stands alone there: no picture and no run
 * of the document is seen, and whoever changes the background changes this one (`laySeen`).
 */
export function seenOnItsOwn(doc: OnTheStage): boolean {
  return ownColour(doc.settings, openEntry(doc)) !== undefined
}

/** The colour that the open diagram of a shape says for itself, also while a look covers it; nothing at the root. */
export function ownBackground(doc: OnTheStage): Color | undefined {
  return openEntry(doc)?.background
}

/**
 * THE WRITER OF THE BACKGROUND THAT IS SEEN: a colour goes to the diagram on the stage where that is drawn on one
 * of its own, else to the settings of the document. Every door of a person that changes the background writes here.
 */
export function laySeen(draft: ArchDocument, color: Color): void {
  if (seenOnItsOwn(draft)) layOwn(draft, draft.openDiagramId!, color)
  else draft.settings.background = color
}

/**
 * Gives a diagram inside a shape a background of its own, or takes it off where no colour is handed in. The
 * settings become another object with it: whoever keeps what it made for the settings makes it anew.
 */
export function layOwn(draft: ArchDocument, id: ID, color: Color | undefined): void {
  const inside = draft.diagrams && Object.hasOwn(draft.diagrams, id) ? draft.diagrams[id] : undefined
  if (!inside || inside.background === color) return
  if (color === undefined) delete inside.background
  else inside.background = color
  draft.settings = { ...draft.settings }
}

/**
 * The background that the document says in its settings, whichever of its diagrams is on the stage. What is SEEN
 * asks `backgroundOf`; who writes, keeps, compares or lists the word of the document asks here.
 */
export function documentBackground(doc: Pick<ArchDocument, 'settings'>): Color {
  return doc.settings.background
}

/** Whether some diagram of the drawing is drawn on another background than the one on the stage. */
export function hasOtherBackgrounds(doc: ArchDocument): boolean {
  const seen = backgroundOf(doc)
  return documentBackground(doc) !== seen || Object.values(doc.diagrams ?? {}).some((inside) => (ownColour(doc.settings, inside) ?? seen) !== seen)
}

/** The two changes that lay one page under a drawing and take it away again. */
export interface OnePage {
  lay: (draft: ArchDocument) => void
  /** Gives back by value what `lay` took, wherever the page still stands; changes nothing in a drawing that has it all. */
  giveBack: (draft: ArchDocument) => void
}

/**
 * One page under every diagram of a drawing, while a picture or a film of it on that page is made: the document
 * says the page as its background, and so does each diagram inside a shape that says one of its own, so a film
 * that goes into a shape stays on the page. The settings become another object each time: whoever keeps what it
 * made for the settings makes it anew, also where the page has the colour of the document and only a diagram
 * said another.
 */
export function onePage(doc: ArchDocument, page: Color): OnePage {
  const own = documentBackground(doc)
  const inside = Object.entries(doc.diagrams ?? {}).flatMap(([id, { background }]) => (background === undefined ? [] : [{ id, background }]))
  return {
    lay(draft) {
      draft.settings = { ...draft.settings, background: page }
      for (const { id } of inside) if (draft.diagrams?.[id]) draft.diagrams[id].background = page
    },
    giveBack(draft) {
      // A colour that came meanwhile is somebody's own, and stays.
      const owed = inside.filter(({ id, background }) => background !== page && draft.diagrams?.[id]?.background === page)
      const whole = draft.settings.background === page
      if ((own === page || !whole) && owed.length === 0) return
      draft.settings = { ...draft.settings, ...(whole && { background: own }) }
      for (const { id, background } of owed) draft.diagrams![id].background = background
    },
  }
}

/** A copy of a drawing as a page of this colour shows it, whichever diagram is open and whatever that one says. */
export function shownOnPage(doc: ArchDocument, page: Color): ArchDocument {
  return { ...doc, openDiagramId: null, settings: { ...doc.settings, background: page } }
}
