import type PptxGenJS from 'pptxgenjs'
import { tellLeftOut } from '../art/drawn'
import { inkFor, mix, selectionColor } from '../model/colors'
import { deckFont } from '../model/deckFont'
import type { ArchDocument, Color, ID, NodeItem } from '../model/types'
import { NAME } from '../name.mjs'
import { buildFlatDiagram, shownSet } from './flat/build'
import { drawnOnPages, heldByDiagrams, shapesDrawn } from './flat/drawn'
import { countDiagram, diagramNotes, fitInside, heroName, isImageDataUrl, resolvePageBackground, shownDiagramName, summaryLine } from './flat/deck'
import type { HeroImage, PageBackground, Rect } from './flat/deck'
import { addShape, addStatesKey } from './flat/pptxShapes'
import { addLinkedShape, addLinkedText, addText, FREEFORM, hex, POINTS_PER_INCH, round, singleLine, slideLink } from './flat/pptxSlide'
import type { Mapping, Slide } from './flat/pptxSlide'
import { backPage, MIN_NAME_POINTS, planSection } from './flat/pages'
import type { PagePlan } from './flat/pages'
import { collectPictures } from './flat/pictures'
import { addBand, addBarWords, addLine } from './flat/pptxBands'
import { addConnector, addConnectorLabel, addHomeLoop, addLoopSign } from './flat/pptxConnectors'
import { picturesInOneColour } from './flat/runsOff'
import { bandsInOneColour, tellOfBandsOnPages } from './flat/sankey'
import { collectSections, linkTargets, sectionStarts } from './flat/sections'
import type { DiagramSection } from './flat/sections'
import { modelPictures } from './flat/solid'
import type { FlatLayer } from './flat/types'
import { xmlSafe } from './flat/xml'

/**
 * The diagram as an editable PowerPoint deck.
 *
 * Slides (16:9): a title slide (with the picture of the view when the caller supplies one), a slide with the
 * whole diagram, then one slide per layer, top layer first. With `slideTitles: false` there is no title slide
 * and no slide has a title: a slide holds the drawing alone. Everything on the diagram slides is a native
 * PowerPoint object that can be restyled and rearranged like any other: shapes carry their own text, connectors
 * are lines with real arrowheads, connector labels are small text boxes. A shape made of artwork is a picture
 * of the artwork with its name in a text box. A shape that has a state wears the mark of the state at its
 * bottom left, and a slide carries the key of the states that it shows under its drawing.
 *
 * A slide has to be readable. A diagram so large that the names on its shapes would come out under
 * `MIN_NAME_POINTS` when it is fitted to a slide is shown whole first, as the overview, and then in parts
 * ("part 1 of 4" …) that are all drawn at one scale. A small diagram is not blown up to fill its slide. See
 * flat/pages.ts and flat/parts.ts.
 *
 * The diagram is the one that is open on the stage. Every sub-diagram that can be reached from it follows as a
 * section of its own ("Inside: <name>", then its layers), drawn the same way. In a slide show, clicking a shape
 * that has a diagram inside jumps to that diagram's slide, and "Back to <parent>" on the section's slides
 * returns to the slide of the diagram it was reached from that shows that shape.
 *
 * The drawing itself is in flat/pptxShapes.ts and flat/pptxConnectors.ts; this file lays out the deck.
 */

export interface PptxOptions {
  /** A rendered picture of the view on the stage for the title slide (named "3D view" unless its `view` is `'2d'`). */
  heroImage?: HeroImage | null
  /** One slide per layer after the diagram slide, when there is more than one layer. Default true. */
  perLayerSlides?: boolean
  /** Same as `perLayerSlides` (the name the export dialog uses). */
  perLayer?: boolean
  /**
   * A section for every sub-diagram reachable from the diagram through shapes that have a diagram inside, with
   * links from those shapes to it and back. Default true.
   */
  includeSubDiagrams?: boolean
  /**
   * A title slide first, and on every slide its title (on the slide of a layer with the square in the colour of
   * the layer). Default true. `false` leaves them out and moves nothing: every object of the drawing stands where
   * it stands in the deck with titles, and no picture of the view is drawn.
   */
  slideTitles?: boolean
  /** Slide colour. Default `'document'`. `'transparent'` means white, as a slide always has a colour. */
  background?: PageBackground
  /** Deck title. Default: the name of the diagram that is open (the document's, or the open sub-diagram's). */
  title?: string
  /** Layers of the open diagram to include. Default: the visible layers. Sub-diagrams show their visible layers. */
  layerIds?: readonly ID[]
  /**
   * Show only: the shapes of the open diagram to draw (`useUI`'s `shownNodeIds`). Null or absent: every shape.
   * Sub-diagrams show everything; a shape that is not drawn leads to no section.
   */
  shownNodeIds?: readonly ID[] | null
  /**
   * Font for all text. A deck cannot carry its own font, and the app's label font (Barlow Semi Condensed) is
   * not installed on most machines, where PowerPoint would substitute a much wider face and re-wrap every
   * label. Arial Narrow ships with Office and with macOS and has nearly the same widths.
   */
  fontFace?: string
  /** Asked once with how much the slides draw (`drawnOnPages`, flat/drawn.ts), before the first slide is made. What it throws ends the export. */
  beforeDrawing?: (drawn: number) => void
  /** Asked again and again while the slides are laid out (`FlatOptions.whileWorking`, and by the pages of each diagram), and no more once `beforeDrawing` has been asked. What it throws ends the export. */
  whileWorking?: () => void
  /**
   * Asked again and again while the pictures of the shapes made of parts are painted, which is after
   * `beforeDrawing` has been asked: before each picture, inside it, and when it lies on its sheet
   * (`solidPicture`, flat/solid.ts). What it throws ends the export.
   */
  whilePainting?: () => void
}

export const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'

/** PowerPoint's standard widescreen slide, in inches. */
const SLIDE = { width: 13.333, height: 7.5 }
const MARGIN = 0.45
const TITLE_BAND = { y: 0.28, height: 0.6, fontSize: 20 }
/** Where the diagram goes on a slide. */
const CONTENT: Rect = { x: MARGIN, y: 1.0, width: SLIDE.width - 2 * MARGIN, height: SLIDE.height - 1.0 - 0.35 }
/** "Back to <parent>", in the strip below the diagram. */
const BACK = { y: SLIDE.height - 0.31, height: 0.22, fontSize: 11, arrow: 0.075 }
export { MIN_NAME_POINTS }

/** The library that writes a deck, loaded on first use: the diagram's deck here and a story's (story/slides.ts) share it. */
export async function loadPptxGen(): Promise<typeof PptxGenJS> {
  const module = await import('pptxgenjs')
  // Depending on how the package was bundled, the class is the default export or sits one level deeper.
  const direct = module.default as unknown
  if (typeof direct === 'function') return direct as typeof PptxGenJS
  return (direct as { default: typeof PptxGenJS }).default
}

/* ------------------------------------------------------------------ slides */

interface Deck {
  pptx: PptxGenJS
  background: Color
  ink: Color
  muted: Color
  fontFace: string
  /** Whether the deck has its title slide and a title on every slide (`PptxOptions.slideTitles`). */
  titled: boolean
  /**
   * Pictures on the slides as data URLs PowerPoint can show: image shapes by the data URL the document has,
   * artwork shapes by `artPictureKey`.
   */
  pictures: ReadonlyMap<string, string | null>
  /** The slide each diagram's section starts on. */
  starts: ReadonlyMap<DiagramSection, number>
  /** The same by sub-diagram id: where a shape with that diagram inside leads. */
  links: ReadonlyMap<ID, number>
}

function newSlide(deck: Deck): Slide {
  const slide = deck.pptx.addSlide()
  slide.background = { color: hex(deck.background) }
  return slide
}

function addSlideTitle(slide: Slide, deck: Deck, text: string, chip?: Color): void {
  const chipSize = 0.16
  const x = chip ? MARGIN + chipSize + 0.12 : MARGIN
  if (chip) {
    slide.addShape('roundRect', {
      x: MARGIN,
      y: round(TITLE_BAND.y + (TITLE_BAND.height - chipSize) / 2),
      w: chipSize,
      h: chipSize,
      rectRadius: 0.03,
      fill: { color: hex(chip) },
      objectName: 'Layer colour',
    })
  }
  addText(slide, singleLine(text), {
    x,
    y: TITLE_BAND.y,
    w: round(SLIDE.width - MARGIN - x),
    h: TITLE_BAND.height,
    fontFace: deck.fontFace,
    fontSize: TITLE_BAND.fontSize,
    bold: true,
    color: hex(deck.ink),
    align: 'left',
    valign: 'middle',
    margin: 0,
    fit: 'shrink',
    isTextBox: true,
    objectName: 'Title',
  })
}

function drawLayer(slide: Slide, layer: FlatLayer, m: Mapping, deck: Deck): void {
  for (const shape of layer.shapes) if (shape.kind === 'zone') addShape(slide, shape, m, deck.pictures, deck.links)
  for (const band of layer.bands ?? []) addBand(slide, band, m)
  for (const loop of layer.homeLoops) addHomeLoop(slide, loop, m)
  for (const connector of layer.connectors) addConnector(slide, connector, m)
  for (const shape of layer.shapes) if (shape.kind !== 'zone') addShape(slide, shape, m, deck.pictures, deck.links)
  for (const words of layer.barWords ?? []) addBarWords(slide, words, m)
  for (const connector of layer.connectors) if (connector.sign) addLoopSign(slide, connector, connector.sign, m)
  for (const connector of layer.connectors) if (connector.label) addConnectorLabel(slide, connector.label, m)
  if (layer.rowName) addLine(slide, layer.rowName, `Layer: ${singleLine(layer.rowName.text)}`, m)
}

function addDiagramSlide(deck: Deck, plan: PagePlan): Slide {
  const { flat } = plan
  const slide = newSlide(deck)
  if (deck.titled) addSlideTitle(slide, deck, plan.title, plan.chip)
  const place = fitInside(flat.bounds.width, flat.bounds.height, CONTENT, plan.scale)
  const m: Mapping = {
    scale: place.scale,
    x: (u) => place.x + (u - flat.bounds.x) * place.scale,
    y: (u) => place.y + (u - flat.bounds.y) * place.scale,
    fontFace: deck.fontFace,
    // On a slide whose usual names can be read, the few that are set a little smaller are held at that size too.
    minNamePoints: plan.readable ? MIN_NAME_POINTS : 0,
  }
  for (const layer of flat.layers) drawLayer(slide, layer, m, deck)
  if (flat.states) addStatesKey(slide, flat.states, m)
  return slide
}

/** "Back to <parent>" below the diagram: a small arrow and the words, both a link to the parent diagram's slide. */
function addBackLink(slide: Slide, deck: Deck, parentName: string, parentSlide: number): void {
  const text = `Back to ${singleLine(parentName)}`
  const link = slideLink(parentSlide, text)
  const { arrow } = BACK
  const middle = BACK.y + BACK.height / 2
  addLinkedShape(
    slide,
    FREEFORM,
    {
      x: MARGIN,
      y: round(middle - arrow),
      w: arrow,
      h: round(2 * arrow),
      line: { color: hex(deck.muted), width: 1.25 },
      objectName: 'Back (arrow)',
      points: [{ x: arrow, y: 0, moveTo: true }, { x: 0, y: arrow }, { x: arrow, y: round(2 * arrow) }],
    },
    link,
  )
  const x = round(MARGIN + arrow + 0.09)
  addLinkedText(
    slide,
    text,
    {
      x,
      y: BACK.y,
      w: round(SLIDE.width / 2 - x),
      h: BACK.height,
      fontFace: deck.fontFace,
      fontSize: BACK.fontSize,
      color: hex(deck.muted),
      align: 'left',
      valign: 'middle',
      margin: 0,
      fit: 'shrink',
      isTextBox: true,
      objectName: 'Back',
    },
    link,
  )
}

/**
 * Adds the slides of one diagram. `backTo` is the slide its "Back" links lead to (see `backPage`); `shown`
 * is the "show only" set, for the notes of the diagram it applies to.
 */
function addSection(deck: Deck, section: DiagramSection, plans: readonly PagePlan[], backTo: number | null, shown: ReadonlySet<ID> | null): void {
  const { flat, parent } = section
  const back = parent && backTo !== null ? { name: parent.name, slide: backTo } : null
  plans.forEach((plan, index) => {
    const slide = addDiagramSlide(deck, plan)
    if (back) addBackLink(slide, deck, back.name, back.slide)
    // The notes go with the first slide of the section: the one the links into it lead to.
    if (index === 0) slide.addNotes(xmlSafe(diagramNotes(singleLine(section.name), countDiagram(section.doc, flat.layers.map((l) => l.id), shown))))
  })
}

function addTitleSlide(deck: Deck, title: string, summary: string, hero: HeroImage | null): void {
  const slide = newSlide(deck)
  const accent = selectionColor(deck.background)
  const titleText = (y: number, h: number, fontSize: number, valign: 'top' | 'middle' | 'bottom') =>
    addText(slide, singleLine(title), {
      x: MARGIN,
      y,
      w: SLIDE.width - 2 * MARGIN,
      h,
      fontFace: deck.fontFace,
      fontSize,
      bold: true,
      color: hex(deck.ink),
      align: 'left',
      valign,
      margin: 0,
      fit: 'shrink',
      isTextBox: true,
      objectName: 'Title',
    })
  const summaryText = (y: number) =>
    addText(slide, summary, {
      x: MARGIN,
      y,
      w: SLIDE.width - 2 * MARGIN,
      h: 0.4,
      fontFace: deck.fontFace,
      fontSize: 14,
      color: hex(deck.muted),
      align: 'left',
      valign: 'top',
      margin: 0,
      isTextBox: true,
      objectName: 'Summary',
    })

  if (hero) {
    titleText(0.3, 0.7, 30, 'middle')
    summaryText(1.0)
    const area: Rect = { x: MARGIN, y: 1.55, width: SLIDE.width - 2 * MARGIN, height: SLIDE.height - 1.55 - 0.35 }
    const place = fitInside(hero.width, hero.height, area)
    slide.addImage({
      data: hero.dataUrl,
      x: round(place.x),
      y: round(place.y),
      w: round(place.width),
      h: round(place.height),
      objectName: heroName(hero),
      altText: `${singleLine(title)}, ${hero.view === '2d' ? 'picture of the view' : '3D view'}`,
    })
    return
  }
  titleText(2.35, 1.4, 48, 'bottom')
  slide.addShape('rect', { x: MARGIN, y: 3.95, w: 0.9, h: 0.06, fill: { color: hex(accent) }, objectName: 'Accent' })
  summaryText(4.2)
}

/* -------------------------------------------------------------------- build */

/** What the pictures of the shapes of parts count for before one is painted: asked for where the deck is asked for. */
export { picturesCounted } from './flat/solid'

/** What a deck draws of a document, as the walk of src/export/flat/drawn.ts is asked: the layers that are asked for and, unless they are left out, the diagrams inside. */
const walkOfDeck = (opts: Pick<PptxOptions, 'layerIds' | 'includeSubDiagrams'>) => [Array.isArray(opts.layerIds) ? opts.layerIds : undefined, opts.includeSubDiagrams !== false] as const

/** How much the diagrams of a deck hold, read from the document alone before anything is laid out: the open diagram on the layers that are drawn and, unless they are left out, the diagrams inside its shapes, each with the marks and the key of its states. */
export function heldByDeck(doc: ArchDocument, opts: Pick<PptxOptions, 'layerIds' | 'includeSubDiagrams'> = {}): number {
  return heldByDiagrams(doc, ...walkOfDeck(opts), true)
}

/** The shapes that a deck draws: those that `heldByDeck` counts. Their pictures are counted before one is painted. */
export function shapesOfDeck(doc: ArchDocument, opts: Pick<PptxOptions, 'layerIds' | 'includeSubDiagrams'> = {}): NodeItem[] {
  return shapesDrawn(doc, ...walkOfDeck(opts))
}

/** Builds the deck and returns it as a `.pptx` blob. Works in the browser and in Node. */
export async function buildPptx(doc: ArchDocument, opts: PptxOptions = {}): Promise<Blob> {
  const PptxGen = await loadPptxGen()
  // A slide always has a colour: a transparent export becomes a white deck (which is what the inks assume).
  const background = resolvePageBackground(doc, opts.background) ?? '#ffffff'
  const title = (typeof opts.title === 'string' && opts.title.trim()) || shownDiagramName(doc) || 'Diagram'
  const fontFace = deckFont(opts.fontFace, doc.settings.brand)
  const perLayer = opts.perLayerSlides ?? opts.perLayer ?? true
  const titled = opts.slideTitles !== false
  const hero = opts.heroImage && isImageDataUrl(opts.heroImage.dataUrl) && opts.heroImage.width > 0 && opts.heroImage.height > 0 ? opts.heroImage : null

  // The open diagram, then the diagrams inside its shapes. The caller's choice of layers is about the open one.
  const layerIds = Array.isArray(opts.layerIds) ? opts.layerIds : undefined
  const shown = shownSet(opts.shownNodeIds)
  const modelsInHand = await modelPictures(doc)
  // A slide blends no two colours along a shape: each band of a Sankey is in one colour, and whoever makes the
  // export hears of it once the slides are planned, of the bands that a slide draws.
  const inOneColour = new Set<ID>()
  // Nor does a slide draw a fill of a picture that runs from one colour to the next: whoever makes the export hears of each such shape.
  const flatOf = (diagram: ArchDocument, isMain: boolean) =>
    picturesInOneColour(
      bandsInOneColour(
        buildFlatDiagram(diagram, { usualFont: true, layerIds: isMain ? layerIds : undefined, shownNodeIds: isMain ? opts.shownNodeIds : null, background, states: true, bands: true, modelPictures: modelsInHand, whileWorking: opts.whileWorking, lines: 'exact' }),
        (_why, band) => void inOneColour.add(band),
      ),
      tellLeftOut,
    )
  const sections = collectSections(doc, title, flatOf, opts.includeSubDiagrams !== false)
  const [main] = sections
  const counts = countDiagram(doc, main.flat.layers.map((l) => l.id), shown)
  const plans = new Map(sections.map((section) => [section, planSection(section, perLayer, CONTENT, POINTS_PER_INCH, section.flat, opts.whileWorking)]))
  for (const [section, pages] of plans) tellOfBandsOnPages(section.flat, pages.map((page) => page.flat), tellLeftOut, inOneColour)
  // Where the deck has a title slide it is slide 1; links are made before the slides they lead to.
  const starts = sectionStarts(sections, (section) => (plans.get(section) as PagePlan[]).length, titled ? 1 : 0)
  opts.beforeDrawing?.(drawnOnPages([...plans.values()].flatMap((pages) => pages.map((page) => page.flat))))

  const pptx = new PptxGen()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = singleLine(title)
  pptx.subject = 'Architecture diagram'
  pptx.author = NAME.display
  pptx.company = NAME.display
  pptx.theme = { headFontFace: fontFace, bodyFontFace: fontFace }

  const ink = inkFor(background)
  const deck: Deck = {
    pptx,
    background,
    ink,
    muted: mix(ink, background, 0.38),
    fontFace,
    titled,
    pictures: await collectPictures(sections.map((section) => section.flat), opts.whilePainting),
    starts,
    links: linkTargets(starts),
  }

  if (titled) addTitleSlide(deck, title, `${summaryLine(counts, sections.length - 1)}.`, hero)
  for (const section of sections) addSection(deck, section, plans.get(section) as PagePlan[], backPage(section, plans, starts), section === main ? shown : null)

  // pptxgenjs returns a Blob only when given no output type, and then cannot be told anything else; bytes
  // work the same in the browser and in Node, and let the blob carry the right media type.
  const bytes = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer
  return new Blob([bytes], { type: PPTX_MIME })
}
