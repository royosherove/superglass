import type { OpName } from '../src/api'
import { EXPLANATION_MOST } from '../src/api/explanationField'
import { CURED_KINDS } from '../src/api/cures'
import { didYouMean, LONGEST_SHOWN, MOST_IDS_SHOWN, show } from '../src/api/fields'
import { DEFAULT_LAYOUT_STRATEGY, LAYOUT_DIRECTIONS, LAYOUT_STRATEGIES, LAYOUT_STRATEGY_NAMES } from '../src/api/layoutStrategies'
import { LIGHTS_BESIDE, LOOKS_WORN, SHOWS_ADDS, STARTS_AGAIN_MEANS } from '../src/api/stepWords'
import { BRAND_FORMAT } from '../src/look/brandRead'
import { GLOW_BOUNDS, HALO_GONE } from '../src/look/glow'
import { COVER_LIMITS } from '../src/model/cover'
import { LINE_MEANINGS, meaningReads } from '../src/model/lineMeaning'
import { LOOP_LOGIC_KINDS } from '../src/model/loopLogic'
import { RADIUS_BOUNDS } from '../src/model/radiusWord'
import { SANKEY_LIMITS } from '../src/model/sankey'
import { SHEET_TINT_BOUNDS } from '../src/model/layerSheet'
import { SANKEY_STYLES, SANKEY_THEMES } from '../src/model/sankeyStyle'
import { ACCOUNT_ID_MAX_LENGTH, accountZoneConcepts } from '../src/model/accountId'
import { READY_STATES, STATE_MAX_LENGTH } from '../src/model/shapeState'
import { FACTORY_LIMITS, LIMITS } from '../src/model/validate'
import { FILL_DIRECTIONS } from '../src/model/fillRun'
import { CANVAS_OF_A_GRADIENT, FILL_OF_A_GRADIENT } from '../src/look/words'
import { FORMS_READ } from '../src/drop/words'
import { PARTS_MARK } from '../src/solid/words'

/**
 * The operation vocabulary, written out once for readers. An agent program cuts a long answer off, so it is told
 * a piece at a time: `superglass apply --help` lists every operation in one line with the rules of every batch
 * (`opsInBrief`), and the MCP server's `get_catalogue` does the same in its own words (`opsAsked`); both say one
 * operation whole with the rules that are about it (`RULES_WITH`). `superglass apply --help all` prints the whole. docs/api.md is the full reference; `applyOps` in src/api is what
 * actually reads an operation.
 *
 * vocabulary.test.ts holds this table to the implementation: every operation is here, every field listed is
 * one the operation reads and none is missing, and every example applies.
 */
export interface OpDoc {
  op: OpName
  /**
   * What it does, in a few words. The lines `does` of all operations and the rules of the list share 10,000
   * letters with the tail of the tool, and mcp/whole.test.ts holds it. A word about a field belongs in
   * `signature`, which the list does not carry.
   */
  does: string
  /** The fields the operation reads (besides `op` and `diagram`), by name. */
  fields: readonly string[]
  /** The same fields as someone would write them: `!` marks a required one, braces show what is inside. */
  signature: string
  example: Record<string, unknown>
}

/** What the glow of a style is, of a shape and of a connector, said after its name. */
export const GLOW_IS = `over ${GLOW_BOUNDS.least} up to ${GLOW_BOUNDS.most} (how strongly a soft halo in its own colour is drawn round it; null or 0 takes it off)`

/** What the corner radius of the style of a shape is, said after its name. */
export const RADIUS_IS = `over ${RADIUS_BOUNDS.least} up to ${RADIUS_BOUNDS.most} (how round the corners of a box, a rounded box or a zone are, in the units of its size; any other kind keeps the word and draws no round corner; null or 0 takes it off)`

/** What the word for the corners of the style of a shape is, said after its name. */
export const CORNER_IS = 'cut|round (cut: the corners of a box, a rounded box or a zone are cut straight, as wide as its radius; any other kind keeps the word; round or null takes it off)'

/** What the word for how the name of one shape is shown is, said after its name. */
export const LABEL_MODE_IS = 'flat|billboard (how the name of this one shape is shown, whatever the drawing says for the others: flat lies on the shape, billboard floats and faces the reader; null takes the word off and the shape follows the drawing again)'

/** What the word for the frame of a zone is, said after its name. */
export const FRAME_IS = 'brackets|whole (brackets: a zone draws four corner brackets in place of its wall and its dashes, any other kind keeps the word; whole or null takes it off; a dash laid without this word takes the brackets off, a style that says both keeps both)'

/** What the prompt of one shape is, said after its name. */
export const PROMPT_WORD_IS = 'the sign that the first line of the label of this one shape begins with once the label is typed or sent, like "$" on a Terminal: one line of 1 to 12 characters of the monospace font, and not the word none, null or undefined; the label follows at once, the new sign in the place of the old one; null takes the prompt off, and its sign where it stands alone or has a space behind it'

/** What the word for where a zone lays its title is, said after its name. */
export const TITLE_AS_IS = 'tab|corner (tab: a zone lays its title on a tab in its corner, any other kind keeps the word; corner or null takes it off)'

/** What the inks of the label of one shape are, said after their name. */
export const INKS_WORD_IS = 'shell|code|none (shell: the label is coloured like the lines of a shell: the first line and every line that begins with the prompt of the shape is a command, in the text colour with its prompt in green; every other line is an answer, in grey; with no prompt the first line alone is a command; code: each comment, each quoted text and each number of the label in a colour of its own, picked by one fixed rule that knows no programming language; none or null gives one colour back)'

/** What the two strengths of a zone do in the style of a shape, said after their names. */
export const ZONE_STRENGTHS_ARE = '0 to 1 each, on a zone alone (how strong its floor is drawn, in place of opacity, and the share of its frame; null takes a word off; a number on another kind is refused)'

/** What the share of the title of a zone does in the style of a shape, said after its name. */
export const ZONE_TITLE_SHARE_IS = '0 to 1, on a zone alone (the share at which the stage draws its title, 0: no title; null takes the word off; a number on another kind is refused)'

/** What the three words of a gradient do in the style of a shape, said after their names: the directions and what each word lays. */
export const SHAPE_GRADIENT_IS = `${FILL_DIRECTIONS.join('|')} (a gradient from fillFrom into fillTo, each a colour as fill takes it; fillTo alone starts at the colour the shape has, fillTo: null makes one colour again; ${FILL_OF_A_GRADIENT})`

/** What the help of setSettings says of the three words of a gradient of the canvas. */
export const CANVAS_GRADIENT_IS = `backgroundFrom, backgroundTo, backgroundDirection: ${FILL_DIRECTIONS.join('|')} (a gradient of the canvas from backgroundFrom into backgroundTo, each a colour as background takes it, both sent together; backgroundDirection alone turns it; backgroundTo: null makes one colour again; a gradient is sent without "background"; ${CANVAS_OF_A_GRADIENT}; under the look dark or neon it waits: palette none in an operation before)`

/** Where a rule of updateWhere finds a shape that has a gradient: said beside the word fill of a rule. */
const FOUND_BY_THE_MIDDLE = 'a shape with a gradient is found by the middle of its two colours'

/** What the two values of the word font of a shape's style do; each sentence writes the names of the two its own way. */
export const FONT_MONO_IS = 'the name or the words of the shape in a monospace font, so that columns line up'
export const FONT_NONE_IS = 'the usual font again'
/** What "mono" does where the word font stands in the style of a connector, and which connector takes no font. */
export const LABEL_FONT_MONO_IS = 'the label of the connector in a monospace font, where every letter is as wide as the next'
export const BAND_TAKES_NO_FONT = 'a band of a Sankey bears no label and takes no font'
/** What null does where the word font stands in the style of a connector. */
export const LABEL_FONT_NULL_IS = 'null does the same on a connector that stands'

/** What the two words of a style that fill a shape with a picture are, as the help of addShape and the tool add_shapes say it: with their names, 400 letters at the most. */
export const SHAPE_PICTURE_IS =
  'a picture repeated on the top of a plain shape or the floor of a zone: picture is the id of a picture among the files of the drawing or the card an upload answered; another kind of shape is refused where named and passed over by updateWhere; pictureTile is the width of a tile, 5 to 100,000 (40 if none is said; alone it changes the tiles that stand); picture null takes it off'

/**
 * The words that the style of a shape takes, each with what it says, typed once for the help of the command and
 * for the tool add_shapes of the MCP server. The words up to prompt are one run; the later ones are joined by
 * `join`, and `fontSaid` is the word font as the sentence writes it.
 */
export const shapeStyleWords = (join: string, fontSaid: string): string =>
  [
    'fill, fillFrom, fillTo, fillDirection: ' + SHAPE_GRADIENT_IS + ', stroke, strokeWidth, textColor (the colour of the name, which stands beside a picture and not on it; "auto" is the ink that suits what it stands on), markColor (the colour of the sign ON an icon tile or a picture, as the toolbar\'s "Mark colour" sets it: a colour, "auto" for the ink that reads on the fill, null for the picture\'s own colours; a concept that the catalogue lists with "no sign" has none: send fill), fontSize, bold, italic, opacity, glow: ' + GLOW_IS + ', radius: ' + RADIUS_IS + ', corner: ' + CORNER_IS + ', labelMode: ' + LABEL_MODE_IS + ', prompt (' + PROMPT_WORD_IS + ')',
    'inks: ' + INKS_WORD_IS,
    fontSaid,
    'iconMode: mono|outline|none (how the shape\'s icon is drawn, as "Icons in one colour" and "Icons as outlines" set it: mono for one colour, its sign in one ink on the shape\'s own fill; outline for a see-through tile with its edge and its sign drawn in one ink; none for the icon as it was made; the ink is markColor where the shape has one, else the ink that reads on its fill)',
    'dash: dashed|dotted|solid (the outline in dashes or in dots: a zone is then a frame of dashes with no wall, any other shape keeps the word and draws its solid outline; solid takes the word off)',
    'frame: ' + FRAME_IS,
    'titleAs: ' + TITLE_AS_IS,
    'fillOpacity, strokeOpacity: ' + ZONE_STRENGTHS_ARE,
    'labelOpacity: ' + ZONE_TITLE_SHARE_IS,
    'picture, pictureTile: ' + SHAPE_PICTURE_IS,
  ].join(join)

const SHAPE_STYLE = 'style {' + shapeStyleWords(', ', 'font: mono|none (mono: ' + FONT_MONO_IS + '; none: ' + FONT_NONE_IS + ')') + '}'
/** Where the packets of the data flow show, as the fields of a connector say it: laid inside round brackets, so it holds none. */
export const PACKETS_SHOW_WHERE =
  'packets show in the app in Basic, flat and in 3D, and in an embedded page, while the flow plays, on connectors whose flow is on; a picture shows only those on their way when it is taken, so none where the server makes it; a saved SVG or 3D model shows none, and a clip shows them'
/** What the other fields of the data flow say of it: where the sentence stands. */
export const PACKETS_SHOW_POINTER = 'where its packets show: as flow of connect says'

const SHAPE_FLOW = `flow {role: auto|source|process|sink, rate, delay, routing: random|all|roundRobin} (${PACKETS_SHOW_POINTER})`
/** What the app does with the state of a shape: the end of what the help and the MCP tool say of `state`. */
export const STATE_KEPT_AND_DRAWN =
  'kept in the file, read by rules and by show-only, said in the outline, and drawn as a small mark at the bottom left of the shape: on the stage and in a picture of it wherever the shape is not too small on the screen (zoomed far out the mark is left out), and in SVG, PDF, slides and the 3D model file'
/** What the word of a sticky note does, as the operations' help and the description of a tool say it. */
export const LABEL_AS_IS =
  '"markdown", on a sticky note alone, which is kind "note" with no concept: its label is then a small document, read as Markdown with headings, lists, strong words, code, links and blocks of code between two fences, and keeps its line breaks; a link is shown and never opened'
const SHAPE_LABEL_AS = `labelAs (${LABEL_AS_IS})`
/** What the help says of the pictures that an operation adds to a sticky note. */
const SHAPE_ADD_PICTURES =
  'addPictures [..] (on a sticky note alone, 1 to 4 PNG, JPEG, GIF or WebP pictures: each the id of a file whose bytes are in the drawing, or a card with the picture inside, { "name": "gate.png", "data": "data:image/png;base64,…" }; the note reads as Markdown, its label names each by its number on a line of its own, ![what it shows](picture 1), and one that the label does not name gets a line at the end)'
/** What an operation does with the pictures that a sticky note has: the one clause of the help of updateShape about them. */
const NOTE_PICTURES_STAY =
  'a label written on a sticky note with pictures keeps a line of its own for each picture that reads ![what it shows](picture 1): no operation writes "pictures", takes a picture off a note, or makes such a note plain or another shape'

const SHAPE_STATE = `state (a short word of your own on where the shape stands, ${STATE_MAX_LENGTH} characters at the most: ${READY_STATES.map((word) => `"${word}"`).join(', ')} or any other; ${STATE_KEPT_AND_DRAWN})`
/** What the help and the MCP tool say of `accountId`, after "for an account zone". */
export const ACCOUNT_ID_IS = `the id of the account that the zone stands for, as text in quotes ("123456789012", ${ACCOUNT_ID_MAX_LENGTH} characters at the most); refused on a shape whose concept is not ${accountZoneConcepts().join(' or ')}; kept in the file, said in the outline and drawn as a second line under the name of the zone`
const SHAPE_ACCOUNT_ID = `accountId (for an account zone: ${ACCOUNT_ID_IS})`
/** What the help says of the link of a Diagram shape. */
const SHAPE_LINK = 'linkedDiagram (on a Diagram shape alone, concept "linked-diagram": the diagram of the workspace that it links to, by its id or its file; no operation links one to a web address)'
const SHAPE_MARK = 'mark {color, glyph (an icon in place of its kind\'s), form: dot|diamond|triangle} (what leaves the shape is drawn this way through every later shape)'
/** How the line of a connector moves, said after its name: the three words of an operation and what each does. */
export const MOVEMENT_IS = 'march, pulse or still (how its line moves while the drawing is open in the app: march makes the dashes of a dashed or dotted line travel, pulse makes the glow of a line that has one breathe, still or null takes the word off; a picture and a saved file show every line still)'

const LINE_STYLE = 'style {color, width, dash: solid|dashed|dotted, arrowStart, arrowEnd: none|arrow|dot|bar (a short line across the end) or null (on a connector that stands: the head goes back to the app), opacity, glow: ' + GLOW_IS + ', animate: ' + MOVEMENT_IS + ', fontSize: 1 to 1000 (the size of the label; null goes back to the size of the drawing), textColor, textBackground: #rgb or #rrggbb (the colour of the label and of the plate under it; null goes back to the usual colour), textPlate: none (no plate under the label; null draws the plate again), font: mono|none (mono: ' + LABEL_FONT_MONO_IS + '; none: ' + FONT_NONE_IS + '; ' + LABEL_FONT_NULL_IS + '; ' + BAND_TAKES_NO_FONT + ')}'
const LINE_FLOW = `flow: true|false (enabled alone; true on a new connector is the usual flow) or {enabled, speed, weight, color, size} (${PACKETS_SHOW_WHERE})`
const SHAPE_FACTORY =
  'factory {role: source|work|wait|none, by: agent|code|person|system, workers (at once; 0 = no limit), takes (seconds), varies: 0..1, hours: always|office|closed (closed: it does no work), holds, patience, gathers, joins, outcomes {name: share}, sends: one|all, laps, makes (a kind of work), every (a source: seconds between arrivals), cost, costPerHour, tokens, fails: 0..1, resumes, flaws: 0..1 (the share of visits that leave the work flawed with nobody knowing), catches: 0..1 (the chance that flawed work is caught here), budget, facts {key: text; "intended.<code>": "yes" marks a finding of that code as intended}} (what it does in a run; null for a field puts it back to its concept\'s default)'
const LINE_FACTORY =
  'factory {role: flow|call|uses|link (a hand-off, a call, uses, a relation), carries (a kind of work), on (the outcome that sends work this way), share (a call: the share of visits that make it, 0..1; a hand-off: its weight among the hand-offs for the same outcome, 0..100), times (a call: how many times a visit makes it), parks, only (a hand-off: taken only by work of this kind; "" = any)} (what it is in a run; null for a field puts it back to its default)'
const SIDES = 'auto|n|s|e|w|up|down'
/** The words a loop may say as its logic, as a signature lists a choice: the model's one table. */
const LOOP_LOGIC = LOOP_LOGIC_KINDS.join('|')
/** The words a connector can say of its two shapes, as a signature offers them. */
const LINE_MEANING = LINE_MEANINGS.join('|')
/** The words a card shows: one field, the same for a shape and a connector, by the name a person knows it by. */
const EXPLANATION = `explanation (words of your own that show on its card when the pointer rests on it, and in the side panel under "Explanation": a text of ${EXPLANATION_MOST.toLocaleString('en-US')} characters at the most, written as a person types it there: **strong**, *emphasis*, \`code\`, "# " a heading, "- " or "1. " a list, an empty line between paragraphs; a table is not drawn, its lines show as written: use sentences or a list; a link is kept as plain words; the mark of a picture is refused; facts and notes show on no card)`

/** The two fields that say the phases of a shape or a connector, as the signature of the operation that draws one lists them. */
const ITEM_PHASES = 'phase (the id or the name of the phase it comes in with; left out: it is there from the first phase), until (the phase it is gone from, a later one; left out: it stays)'
/** The same two fields on an operation that changes what is drawn. */
const ITEM_PHASES_CHANGED = 'phase, until (the phase it comes in with and the phase it is gone from, as in addShape; null takes one off)'

export const OPS: readonly OpDoc[] = [
  {
    op: 'addLayer',
    does: 'add a layer to the stack',
    fields: ['name', 'where', 'relativeTo', 'color', 'visible', 'locked', 'sheetTint', 'id'],
    signature: 'name, where: above|below (default above), relativeTo (a layer; without it: top or bottom of the stack), color, visible, locked, sheetTint (as in updateLayer: it shows once the sheet is solid), id',
    example: { op: 'addLayer', name: 'Infrastructure', where: 'below' },
  },
  {
    op: 'updateLayer',
    does: 'rename, recolour, hide, lock or move a layer, or set how solid, how large and of which outline its sheet is',
    fields: ['layer', 'name', 'color', 'visible', 'locked', 'index', 'ground', 'solid', 'outlineOnly', 'moveBy', 'sheet', 'sheetShape', 'sheetGlow', 'sheetTint'],
    signature:
      'layer!, name, color, visible, locked, index (place in the stack, 0 = bottom), ground: true, solid (its sheet in the 3D view: 0 see-through … 1 solid), outlineOnly: true (nothing of its sheet but a striped outer edge and its name; false, or a number for solid, brings the sheet back), moveBy: { x, z } (moves the layer across its plane with its shapes, as a drag of its name does), sheet: { x, z, width, depth } (the middle and the size of its sheet; refused where a shape of the layer would be left out, with a box that holds them and is taken when it is sent; refused on a locked layer; null: the size that fits its shapes again), sheetShape: square|rounded|circle|diamond|hexagon (the outline of its sheet; a locked layer takes it too; null: the square again), ' +
      `sheetGlow (a soft light along the border of its sheet in the 3D view: over ${HALO_GONE} up to ${GLOW_BOUNDS.most}; null or 0 takes it off; the sheet of the layer in hand keeps its own look), sheetTint (how much more of the layer's colour its solid sheet wears in the 3D view: over ${SHEET_TINT_BOUNDS.least} up to ${SHEET_TINT_BOUNDS.most}, the strongest colour on which names stay easy to read; null or 0: the quiet wash of its colour again)`,
    example: { op: 'updateLayer', layer: 'Layer 1', name: 'Clients', color: 'teal' },
  },
  {
    op: 'removeLayer',
    does: 'remove a layer with its shapes and their connectors',
    fields: ['layer'],
    signature: 'layer!',
    example: { op: 'removeLayer', layer: 'Scratch' },
  },
  {
    op: 'mergeLayers',
    does: 'merge layers into one, as the layers pane does: the shapes of the others move to the layer that stays, where they stood; the result says which layer stays and how many shapes moved',
    fields: ['layers', 'into'],
    signature: 'layers! [..] (two or more, by id or name), into (the one of them that stays; default: the topmost of them)',
    example: { op: 'mergeLayers', layers: ['Scratch', 'Agents'], into: 'Agents' },
  },
  {
    op: 'splitLayer',
    does: 'split a layer in two: the named shapes go to a new layer beside it; mergeLayers is the way back',
    fields: ['layer', 'shapes', 'name', 'id'],
    signature: 'layer!, shapes [..] (shapes of that layer, by id or label, not all of them; left out: the new layer is empty), name (of the new layer), id',
    example: { op: 'splitLayer', layer: 'Layer 1', shapes: ['Orders', 'Payments'] },
  },
  {
    op: 'addShape',
    does: 'add a shape, from a concept or as a bare kind',
    fields: ['kind', 'concept', 'label', 'labelAs', 'addPictures', 'layer', 'position', 'in', 'size', 'style', 'lift', 'rotation', 'flow', 'factory', 'mark', 'locked', 'state', 'accountId', 'linkedDiagram', 'startPoint', 'endPoint', 'explanation', 'image', 'file', 'artSvg', 'parts', 'phase', 'until', 'id'],
    signature: `concept (catalogue id; drawn the way the document's shape theme draws it; also the id of a shape of an installed pack, x-<folder>.<file>, as the page of the pack lists it) and / or kind, label, ${SHAPE_LABEL_AS}, ${SHAPE_ADD_PICTURES}, layer (default: the ground layer), position {x, z} or "auto" (default), in (a zone to put it inside: its label or id), size {width, depth, height}, ${SHAPE_STYLE}, lift, rotation, ${SHAPE_FLOW}, ${SHAPE_FACTORY}, ${SHAPE_MARK}, locked, ${SHAPE_STATE}, ${SHAPE_ACCOUNT_ID}, ${SHAPE_LINK}, startPoint and endPoint (true: a run starts, or ends, at this shape; false: none does, whatever the drawing reads; not for a text or a note), ${EXPLANATION}, image (data URL, for kind image), file (for kind image, in place of image: a stored file, as an id of the document's files or the card an upload answered: { "hash", "bytes", "type", "name" }; for kind art: a 3D model that the document holds, by its id, and the shape stands as that model; a model file (${FORMS_READ.join(', ')}) in the folder of the diagram comes into the document at the command line (files add <path> --diagram <diagram>) or by "model" of the MCP tool add_shapes), artSvg (a picture of your own as SVG text: a viewBox and plain filled shapes), parts (a shape of your own that stands in 3D, in place of a kind; "concept" beside it says what it is, so that a run and a story go through it: { ${PARTS_MARK}: "shape/1", "parts": [ { "is": "box" | "cylinder" | "cone" | "sphere" | "rod" | "outline", "at": [x, y, z], "size": [..], "colour": "#rrggbb", "opacity": 0.4 where it is glass, "bevel": 2 where its edges are round } ] }; the answer says its size), ${ITEM_PHASES}, id`,
    example: { op: 'addShape', concept: 'claude-code', label: 'Coding agent', layer: 'Agents' },
  },
  {
    op: 'updateShape',
    does: 'change a shape, or several the same way; "layer" moves it, "in" puts it in a zone, "concept" turns it into something else',
    fields: ['shape', 'shapes', 'label', 'labelAs', 'addPictures', 'artSvg', 'parts', 'kind', 'concept', 'position', 'size', 'style', 'lift', 'rotation', 'flow', 'factory', 'mark', 'locked', 'state', 'accountId', 'linkedDiagram', 'startPoint', 'endPoint', 'explanation', 'layer', 'in', 'phase', 'until', 'fromPhase'],
    signature: `shape or shapes [..] or shapes: "all", label, artSvg (a new picture for ONE shape that is artwork, judged as addShape's: the shape keeps its id, its connectors and its steps in the scenarios, and takes the picture's size unless its size was set by hand), parts ("keep" beside a new concept: the figure stays as it is drawn, and so with "artSvg": "keep" for a picture of its own; else new parts for ONE shape that is a picture or a figure of its own, or with its concept beside them for any other, judged as addShape's: the shape keeps its id, its connectors and its steps, and the figure is fitted into the size the shape has), labelAs (as in addShape, on sticky notes alone; null makes the note plain again, and label alone never changes it; ${NOTE_PICTURES_STAY}), addPictures (as in addShape, on one sticky note: they land behind those that it has, and the answer says the number of each), kind (takes the new kind's size and look where the old kind's were untouched), concept (becomes that concept as the shape theme draws it, keeping what was changed by hand; null clears the tag), position {x, z} (either or both), size {width, depth, height}, ${SHAPE_STYLE}, lift, rotation, ${SHAPE_FLOW}, factory (run properties, as in addShape: the fields given are merged in; null for a field, or for all of it, goes back to the defaults), ${SHAPE_MARK}; the parts given are set, null for glyph or form takes it off, null for all of it takes the mark away, locked, state (as in addShape; null takes it off), accountId (as in addShape; null takes it off), linkedDiagram (as in addShape; null takes the link off), startPoint and endPoint (as in addShape; null takes the word off; among several shapes a text or a note is left and counted), explanation (as in addShape; several shapes named here share the one explanation; null takes it off), layer, in (a zone; null takes it out), ${ITEM_PHASES_CHANGED}, fromPhase (a later phase, by id or name: the label, position, size and concept or kind sent here count from it on and earlier phases keep the shape as it was; no other field goes with it)`,
    example: { op: 'updateShape', shape: 'Ledger', label: 'General ledger', style: { fill: 'violet' } },
  },
  {
    op: 'updateWhere',
    does: 'change every shape, or every connector, that matches a rule, in one step; the result says how many matched',
    fields: ['shapes', 'connectors', 'set', 'everywhere'],
    signature:
      'shapes {concept, kind, family (a catalogue section), does (who works there: agent, code, person or system), layer, label ("*db", * is any text), labelMatches (a regular expression), fill (' + FOUND_BY_THE_MIDDLE + '), in (a zone), connected, hasSubDiagram, locked, state (one word or a list: shapes whose state is one of them, case ignored), among [..], not {..}} ' +
      'or connectors {label, labelMatches, from, to, touches (a shape, or a shape rule), routing, dash, color, crossLayer, means (one word or a list: connectors that say one of them), not {..}}; every field given must hold, a list means any of its values, {} matches all. ' +
      'set! (shapes: kind, concept, size, style, lift, rotation, flow, factory, mark, locked, state, accountId, layer, startPoint, endPoint, phase, until; connectors: label, means, routing, fromSide, toSide, fromOffset, toOffset, style, flow, factory, phase, until), everywhere: true (every diagram of the document, not one)',
    example: { op: 'updateWhere', shapes: { concept: 'service' }, set: { style: { fill: 'teal' } } },
  },
  {
    op: 'removeShape',
    does: 'remove shapes and their connectors',
    fields: ['shape', 'shapes'],
    signature: 'shape or shapes [..]',
    example: { op: 'removeShape', shapes: ['Ledger', 'n7'] },
  },
  {
    op: 'moveToLayer',
    does: 'move shapes to another layer, keeping their positions; with contents a zone takes the shapes that stand in it along',
    fields: ['shape', 'shapes', 'layer', 'contents'],
    signature: 'shape or shapes [..], layer!, contents (true: each zone among the shapes goes with the shapes that stand in it, and say tells you how many came and which locked ones stayed; default: the named shapes alone, and say tells you how many shapes stand in a moved zone and stayed)',
    example: { op: 'moveToLayer', shapes: ['Orders DB', 'Sessions'], layer: 'Data' },
  },
  {
    op: 'connect',
    does: 'draw a connector between two shapes (on the same layer or across layers); the same shape as "from" and "to" connects that shape to itself (a zone is refused)',
    fields: ['from', 'to', 'label', 'labelAlong', 'means', 'routing', 'fromSide', 'toSide', 'fromOffset', 'toOffset', 'style', 'flow', 'factory', 'waypoints', 'explanation', 'logic', 'fromInside', 'toInside', 'value', 'back', 'phase', 'until', 'id'],
    signature: `from!, to!, label, labelAlong: 0..1 (where the label stands along the line: 0 its start, 1 its end; left out: where the router puts it), means: ${LINE_MEANING} (what the connector says of its two shapes: ${meaningReads('trusts', '"from"', '"to"')}, so where B may assume A, draw it from A to B), routing: orthogonal|straight|curved, fromSide, toSide: ${SIDES}, fromOffset, toOffset: -1..1 (where along a side of n, s, e or w the end attaches; 0 is the middle, -1 the west or north end), ${LINE_STYLE}, ${LINE_FLOW}, ${LINE_FACTORY}; for a person who works in AI factory the connector gets the look of what it is read as (a call thinner, uses dashed with a dot, a relation dotted) and no data flow along a use or a relation (kept where both shapes stay out of a run), with or without a role, and style and flow given here win; in Basic only a role given here brings a look, waypoints [{x, z}], ${EXPLANATION}, logic: ${LOOP_LOGIC} (only where "from" and "to" are one shape: what the connector says, "while" for again and again while something holds, "recursive" for a shape that calls itself; in AI factory "while" also makes a run go round it, as in updateConnector), fromInside, toInside (a shape of the diagram inside "from" or "to", by id or label: the shape inside that the connector comes out of, or goes in at; without it a run goes in where the app chooses and leaves when the inside is done), value: 0..${SANKEY_LIMITS.amount} (an amount: the connector is a band of the Sankey of which "from" and "to" are two bars, as wide as its amount; between other shapes it is refused: setSankey adds a bar), back: true (only with value: the band is the one that goes back in its ring), ${ITEM_PHASES}, id`,
    example: { op: 'connect', from: 'Web shop', to: 'API gateway', label: 'HTTPS' },
  },
  {
    op: 'updateConnector',
    does: 'change a connector: its label, look, route, where its ends attach, which shapes it joins, or the logic that a connector from a shape to itself says',
    fields: ['connector', 'from', 'to', 'label', 'labelAlong', 'means', 'routing', 'fromSide', 'toSide', 'fromOffset', 'toOffset', 'style', 'flow', 'factory', 'waypoints', 'explanation', 'logic', 'fromInside', 'toInside', 'reverse', 'value', 'back', 'bow', 'phase', 'until'],
    signature: `connector! (id, label or {from, to}), from, to (re-attach that end to another shape), label, labelAlong: 0..1 (as in connect; null gives the label's place back to the router), means: ${LINE_MEANING} (as in connect; null takes it off), routing, fromSide, toSide, fromOffset, toOffset: -1..1 (null lets the router place the end again), ${LINE_STYLE}, ${LINE_FLOW}, factory (what it is in a run, as in connect: merged in; null for a field, or for all of it, goes back to the defaults; the look stays), waypoints (null removes them), explanation (as in connect; null takes it off), logic: ${LOOP_LOGIC} (only on a connector whose two ends are one shape when the operation is done: what it says; null takes it off; for a person who works in AI factory "while" makes it a hand-off for the first way its shape ends that says no, a shape with none is given "failed" at 10%, and the shape gives up after 3 laps where it had no number, and the result says what was laid; what was set by hand stays: a call, a use, or a hand-off with an outcome that says yes, a share or a kind of work keeps all of it and gets the word, and the laps where the shape had none; any other value, on a connector that said "while", takes off only a hand-off that is to the letter what "while" lays (its factory is the role and the outcome "while" asks for, nothing more), and the result says what went and what stays; in Basic the word alone is laid), fromInside, toInside (the shape inside that it comes out of or goes in at, as in connect; null takes it off, and an end that is given another shape lets go of it), reverse: true (swaps the ends whole: a way in becomes a way out; in AI factory the result says what the turn did to a run), value: 0..${SANKEY_LIMITS.amount} (the amount of a band of a Sankey; on a connector between two bars of one Sankey it makes the connector a band of it; null makes a band a plain connector), back (true marks a band as the one that goes back in its ring; false or null takes the mark off), bow: -${SANKEY_LIMITS.frameMost}..${SANKEY_LIMITS.frameMost} (bends a band of a Sankey: how far its middle is pulled across the flow, above 0 toward +z, written as sent; 0 or null straightens it; a bend that the band has no room for is kept and drawn straight), ${ITEM_PHASES_CHANGED}`,
    example: { op: 'updateConnector', connector: { from: 'Orders', to: 'Orders DB' }, label: 'SQL', style: { dash: 'dashed' } },
  },
  {
    op: 'removeConnector',
    does: 'remove a connector',
    fields: ['connector'],
    signature: 'connector! (id, label or {from, to})',
    example: { op: 'removeConnector', connector: 'e4' },
  },
  {
    op: 'addLegend',
    does: 'lay a legend: what colours, lines, badges and shapes mean, and the connector styles',
    fields: ['colours', 'rows', 'connectors', 'everywhere', 'layer', 'at'],
    signature: 'colours {"<fill>": "<what it means>"} (12 at the most), rows [{connector, badge or shape: what to show, words: what it means}] (the line of a connector, the badge of a shape, or a small picture of a shape; 12 at the most; left out: those of the legend that stands stay), connectors (false leaves the connector styles out; beside colours or rows they are listed where two or more are in use and no row shows a line; with neither, they are the legend), everywhere: true (every diagram of the document), layer (the layer it stands on; default: the ground layer, or the lowest layer with something on it while the ground is the empty first layer), at {x, z} (the top left corner of its zone; default: under everything the diagram holds, at its left edge); sent again, it replaces the legend it laid before, in its place',
    example: { op: 'addLegend', colours: { '#2f7d5b': 'We bake it', smoke: 'We buy it' } },
  },
  {
    op: 'addLoop',
    does: 'add a loop: a thing of its own that runs from one shape (its home) out to another (its end) and back; it is not a connector',
    fields: ['home', 'end', 'out', 'back', 'color', 'outLabel', 'backLabel', 'wide', 'hidden', 'outBends', 'backBends', 'id'],
    signature: `home!, end! (two different shapes, each by id or label), out, back (lists of the shapes passed on the trip out and on the trip back, in order, each by id or label; ${LIMITS.loopMembers} at the most in all), color (left out: the next colour that no loop at the home wears), outLabel, backLabel (the text on the way out and on the way back), wide (how wide it is: above 0 and at most 1; 1 is a full circle), hidden: "out" or "back" (the trip that is not drawn), outBends, backBends (the points that bend the way out and the way back: a list of {at, by} for each side, as updateLoop takes it and holds it to its bounds), id`,
    example: { op: 'addLoop', home: 'Orders', end: 'Shipping' },
  },
  {
    op: 'updateLoop',
    does: 'change a loop: its home, its end, the shapes that it passes or its colour, or swap the two shapes',
    fields: ['loop', 'home', 'end', 'out', 'back', 'color', 'outLabel', 'backLabel', 'wide', 'hidden', 'reverse', 'outBends', 'backBends'],
    signature: 'loop! (id or {home, end}), home, end (another shape), out, back (a list replaces that list, an empty one empties it), color, outLabel, backLabel (the text on the way out and on the way back; null takes it away), wide (as in addLoop; null gives the usual width again), hidden: "out", "back" or "none" (the trip that is not drawn; "none" draws both again), reverse: true (swaps home with end and out with back; not together with any of the four), outBends, backBends (the points that bend the way out and the way back: a list of {at, by} replaces the points of that side, null or [] makes it plain again; at, from 0.1465 to 0.8535, is how far along the straight way between the two tips of the loop the point stands; by, above 0 and at most 1,000,000, is how far out the line lies there: 1 where the plain side lies, 2 twice as far; 6 a side at the most, and points whose at differ by 0.131 or more always fit; not together with another home or end)',
    example: { op: 'updateLoop', loop: { home: 'API gateway', end: 'Payments' }, color: '#ff8fb1' },
  },
  {
    op: 'removeLoop',
    does: 'remove a loop',
    fields: ['loop'],
    signature: 'loop! (id or {home, end})',
    example: { op: 'removeLoop', loop: 'h1' },
  },
  {
    op: 'setSankey',
    does: 'make a Sankey from links: a bar for each name and a band for each amount that flows from one bar to another; or, with "sankey", change that Sankey: its links, what it counts, its look, its frame, the columns and the order of its bars, and where a bar stands by hand',
    fields: ['sankey', 'links', 'replace', 'unit', 'style', 'theme', 'fall', 'at', 'size', 'columns', 'hand', 'order', 'layer', 'id'],
    signature: `links! [{from!, to! (the name of a bar, or its id; a name that no bar of this Sankey wears makes a bar), value! (the amount, 0 or more), label, color}] (1 to ${SANKEY_LIMITS.bands}; a link that cannot be taken is left out with a warning and the rest is done), sankey (its id, a bar of it by id or label, or a band by id; with it that Sankey is changed: the links are laid onto it, where a pair of bars that has a band gets the amount, a new pair a band, a new name a bar and nothing is removed; links may then be left out, and every other field but id is laid on what stands), replace: true (only with sankey and links: the Sankey is left with these links alone; a band between a pair of bars that no link names is removed, and a bar that is left without a band goes with every connector at it), unit (what is counted, like "$" or "TWh": one line, ${SANKEY_LIMITS.unit} characters at the most; with sankey, null says plain numbers again), style: ${[...SANKEY_STYLES.keys()].join('|')} (a style that this build does not draw yet is kept as a word, and the result says what is drawn), theme (its colours): ${[...SANKEY_THEMES.keys()].join('|')}, fall: 0..${SANKEY_LIMITS.fall} (how far each column stands lower than the one before it in 3D; left out: flat), at {x, z} (the top left corner of its frame; left out: under what the diagram holds), size {width, depth} (its frame along the flow and across it, each ${SANKEY_LIMITS.frameLeast}..${SANKEY_LIMITS.frameMost}), columns {bar: 0..${SANKEY_LIMITS.columns - 1}} (only with sankey: the column of a bar, by its id or label; null for a bar gives it back to its flows, null for all every bar), hand {bar: {x, z, height}} (only with sankey: where a bar stands by hand, by its id or label: x along the flow and z across it from where the Sankey lays the bar, each -${SANKEY_LIMITS.hand}..${SANKEY_LIMITS.hand}, and its height ${SANKEY_LIMITS.handHeightLeast}..${SANKEY_LIMITS.handHeightMost}; what an entry leaves out, the Sankey says; null for a bar puts it back, null for all every bar; a bar that columns or order move is laid again), order: tidy | [bars] (only with sankey: "tidy" searches every column for an order with few crossings; a list of bars of one column, by id or label, gives those bars, from the top, the places that they hold among them), layer (of its new bars), id (of a new Sankey)`,
    example: { op: 'setSankey', links: [{ from: 'Salary', to: 'Budget', value: 80 }, { from: 'Budget', to: 'Rent', value: 30 }], unit: '$' },
  },
  {
    op: 'removeSankey',
    does: 'remove a Sankey with its bars and every connector at them; with keepShapes its bars stay as shapes and its bands as plain connectors',
    fields: ['sankey', 'keepShapes'],
    signature: 'sankey! (its id, a bar of it by id or label, or a band by id), keepShapes: true',
    example: { op: 'removeSankey', sankey: 'sk1' },
  },
  {
    op: 'setSettings',
    does: 'document settings; with "diagram", the background of that sub-diagram alone',
    // One setting a line: two changes of different settings then touch different lines.
    fields: [
      'background',
      'layerSpacing',
      'showLayerPlanes',
      'showGrid',
      'showShadows',
      'gridSize',
      'snapToGrid',
      'gridColor',
      'gridStyle',
      'bundles',
      'layersApart',
      'explains',
      'labelMode',
      'shapeTheme',
      'brand',
      'palette',
      'dimLevel',
      'connectorFontSize',
      'shapeFontSize',
      'layerFontSize',
      'backgroundPicture',
      'backgroundPictureTile',
      'backgroundFrom',
      'backgroundTo',
      'backgroundDirection',
      'sim',
    ],
    signature: [
      'background (a colour, or blueprint|paper|graphite|white|black; with "diagram" and no other setting it is that sub-diagram\'s own, and null takes it off)',
      CANVAS_GRADIENT_IS,
      'layerSpacing (0 flattens the stack)',
      'showLayerPlanes',
      'showGrid',
      'showShadows',
      'gridSize',
      'snapToGrid',
      'gridColor (# and three or six hex digits; null: the usual colour)',
      'gridStyle: lines|dots|scanlines (null: lines)',
      'bundles (true: three or more curved connectors of one colour, width and dash between the same two zones or shapes run side by side; false: each is drawn alone)',
      'layersApart (true: the flat view draws each layer below the one above it, so shapes placed one above another for 3D no longer hide each other there; nothing is moved; false: each layer lies where its shapes stand)',
      'explains (true: the drawing explains and nobody runs it, so no finding about running it is listed, whatever its shapes are; a story still plays; false: what it holds decides)',
      'labelMode: flat|billboard',
      'shapeTheme: tiles|notation|schematic|slate|pictograms|silhouettes|factory-floor|hand-drawn|classic (the pictures concept shapes are drawn with; switching restyles them all)',
      `brand: {format: "${BRAND_FORMAT}", version: 1, name, colours, settings, shapes: [{where, style}], connectors, layers, start, font, pictures: {logo}} | the id of a brand of the workspace | none (your own colours, lines, canvas and corners on the whole drawing, in every diagram, and on what later operations add; what was chosen for a shape stays and is counted; "artSvg": "brand:logo" on a shape is its logo; none takes it off)`,
      'palette: dark|neon|none (the whole drawing in a dark or a neon look: ordinary colours in every diagram, counted in the answer; a shape added or pasted and a block inserted while the look stands come in the look; set it again only to take in shapes copied in an older version of the app; none brings back every colour that the look turned and nobody changed since)',
      'dimLevel: auto|0.1 to 0.9 (how far the rest steps back while a step of a scenario is lit: auto reckons it from the background so that names can still be read; 0.1 the rest nearly gone, 0.9 almost as drawn; 0.25 is what every drawing had before)',
      'connectorFontSize: 1 to 1000 (the size of the label of every connector that says none of its own; null goes back to 13)',
      'shapeFontSize: 6 to 200 (the size of the text on the shapes of the drawing; every text on every shape gets larger or smaller by the same share; null goes back to 15)',
      'layerFontSize: 1 to 1000 (the size of the names of the layers beside their sheets in 3D; null goes back to 14)',
      'backgroundPicture: an id of the files of the drawing | the card an upload answered | null (the picture of the canvas, a PNG, JPEG, GIF or WebP; it repeats over the canvas colour; null takes it off)',
      'backgroundPictureTile: 5 to 100000 (the width of one tile of the canvas picture, 40 where none is said; alone it changes the tiles of the picture that stands)',
      `sim {speed, maxPackets, seed, showCounters} (${PACKETS_SHOW_POINTER})`,
    ].join(', '),
    example: { op: 'setSettings', background: 'paper', layerSpacing: 320 },
  },
  {
    op: 'setNotation',
    does: 'write the drawing as a C4 model, as a threat model or in plain shapes, and turn it back; names, places, connectors and runs stay',
    fields: ['to', 'map'],
    signature:
      'to! c4|threat|plain|aws|none (aws: what was a service of AWS is one again; none: every shape is what it was), map {"<concept>": "<concept>"} (what the shapes that were the first become; for one with no counterpart, which stays and is named in the answer), diagram (that one alone, "root" for the main one; default: every diagram)',
    example: { op: 'setNotation', to: 'c4', map: { schedule: 'c4-container' } },
  },
  {
    op: 'rename',
    does: 'rename the document, or the sub-diagram named by "diagram"',
    fields: ['name'],
    signature: 'name!',
    example: { op: 'rename', name: 'Checkout, as built' },
  },
  {
    op: 'createSubDiagram',
    does: 'give a shape a new, empty diagram of its own; returns its id (g1); one that exists already goes in with insertDiagram',
    fields: ['shape', 'name', 'id'],
    signature: 'shape!, name, id',
    example: { op: 'createSubDiagram', shape: 'Orders', name: 'Inside Orders' },
  },
  {
    op: 'insertDiagram',
    does: 'put a copy of a diagram that exists already inside a shape, with every diagram inside it, its pictures and its explanations: one operation in place of writing its shapes again; the shapes of the copy keep the ids they have in the original, the diagrams get new ones, and the result says which, and what stayed in the original (its stories and decisions come with "with")',
    fields: ['shape', 'from', 'document', 'name', 'id', 'replace', 'phase', 'with', 'live'],
    signature: 'shape! (add it first), from (the id or the file name of a diagram of the workspace, as it stands now) or document (a whole drawing), name (default: the name of the original), id (of the diagram inside), replace (true: takes the place of a diagram with shapes that the shape has; an empty one gives way without it), phase (the phase of the original to copy, by its name), with (["stories", "decisions"]: they come along, told of the copy), live (true, with from: the copy follows the original by itself, until something in it is changed here)',
    example: { op: 'insertDiagram', from: 'bakery', shape: 'Orders' },
  },
  {
    op: 'updateFromOriginal',
    does: 'bring copies that insertDiagram made up to date from their originals; what was changed here stays',
    fields: ['shape', 'shapes', 'from', 'overwrite', 'looks', 'live'],
    signature: 'shape or shapes [..] (the shapes that open the copies), or from (the id of an original: every copy of it), or "diagram": "g1" (that copy); none of them: every copy in the drawing. overwrite (true: takes the original for what was changed here too), looks ("original": the places and the looks of the original too), live (true: they follow their originals by themselves from now on; false: no longer, and nothing is brought in)',
    example: { op: 'updateFromOriginal', shape: 'Orders' },
  },
  {
    op: 'linkSubDiagram',
    does: 'point more shapes at an existing sub-diagram, or unlink them',
    fields: ['shape', 'shapes', 'to'],
    signature: 'shape or shapes [..], to! (a sub-diagram, or null to unlink)',
    example: { op: 'linkSubDiagram', shapes: ['Payments', 'Shipping'], to: 'g1' },
  },
  {
    op: 'wrapShapes',
    does: 'wrap shapes in one new shape that holds them as its diagram inside: they and the connectors between them go inside under their ids, the connectors to other shapes end at the new shape, and the scenarios follow; the result says what was wrapped',
    fields: ['shapes', 'concept', 'kind', 'label', 'layer', 'id'],
    signature: 'shapes! [..] (two or more, by id or label), concept or kind (what the new shape is; default: a rounded box), label, layer (the one of their layers it stands on; default: the one that holds most of them), id',
    example: { op: 'wrapShapes', shapes: ['Orders', 'Payments'], concept: 'step', label: 'Billing' },
  },
  {
    op: 'unwrapShape',
    does: 'unwrap a shape, the reverse of wrapShapes: the diagram inside it comes back onto the diagram the shape stands on, each connector that ended at the shape ends at the shape inside it said, the scenarios follow, and the shape goes; the result lists the shapes that came out and says what was done',
    fields: ['shape'],
    signature: 'shape! (one with a diagram inside that no other shape opens)',
    example: { op: 'unwrapShape', shape: 'Payments' },
  },
  {
    op: 'moveInto',
    does: 'move shapes into the diagram inside another shape, which gets one where it has none: the connectors between them go with them, a connector to a shape that stays ends at that shape, and the scenarios follow; the result lists the shapes by their ids inside and says what became of the connectors',
    fields: ['shapes', 'into'],
    signature: 'shapes! [..] (one or more, by id or label), into! (the shape that they go into, on the same diagram)',
    example: { op: 'moveInto', shapes: ['Orders', 'Payments'], into: 'Shipping' },
  },
  {
    op: 'copyShapes',
    does: 'copy shapes with the connectors between them: a copy holds what its original holds and opens the same diagram inside; the copies stand beside their originals, or at a position, on another layer or in another diagram; the result lists the new shapes in the order named, then with contents the copies of what stands in a named zone, and the new connectors, and says what was copied',
    fields: ['shapes', 'into', 'layer', 'position', 'contents'],
    signature: 'shapes! [..] (one or more, by id or label), into (the diagram the copies go to: a sub-diagram id or name, or root; default: the diagram the shapes are in), layer (every copy stands on this layer of the diagram they go to; default: each on the layer of its original, and in another diagram on the same storeys, counted from its ground layer), position {x, z} (where the middle of the copies lands; default: beside the originals, or at their own places on another layer or in another diagram; at the middle of the originals the copies lie exactly on them, and say tells you so), contents (true: each zone among the shapes is copied with the shapes that stand in it, locked ones too, and the connectors among them; default: the named shapes alone, and say tells you how many shapes stand in a copied zone and were not copied)',
    example: { op: 'copyShapes', shapes: ['Orders', 'Payments'] },
  },
  {
    op: 'groupShapes',
    does: 'group two or more shapes of one layer, as Group does in the app: a person picks and moves them as one',
    fields: ['shape', 'shapes', 'id'],
    signature: 'shape or shapes [..] (two or more of one layer; a shape of another group brings its group), id',
    example: { op: 'groupShapes', shapes: ['Orders', 'Payments', 'Shipping'] },
  },
  {
    op: 'ungroupShapes',
    does: 'end every group that a named shape is in: its shapes are separate shapes again',
    fields: ['shape', 'shapes'],
    signature: 'shape or shapes [..] (one shape of a group is enough)',
    example: { op: 'ungroupShapes', shape: 'Web shop' },
  },
  {
    op: 'saveView',
    does: 'save a camera position to come back to or to export from, or make it the start view: the view the drawing opens with; or rename a saved view',
    fields: ['view', 'name', 'look', 'position', 'target', 'projection', 'zoom', 'start', 'slowTurn'],
    signature:
      'view (the saved view to change, by its id or name: "name" is then its new name, its camera stays unless one is sent, and no view is made; where two views have one name, send the id), name, look: iso|top|front|side (default iso), or position [x, y, z] and target [x, y, z] (y is up), projection: perspective|orthographic, zoom, ' +
      'start: true (the drawing opens with this view from now on; false: no longer. One view at the most for each diagram: with diagram, the view from which a person who goes inside that shape is shown its diagram. With start and nothing of the camera, a view that is there keeps its camera), ' +
      'slowTurn: true (with start: true or on the start view: the drawing opens turning slowly once round; false: it opens still)',
    example: { op: 'saveView', name: 'Overview', look: 'iso' },
  },
  {
    op: 'removeView',
    does: 'remove a saved view',
    fields: ['view'],
    signature: 'view!',
    example: { op: 'removeView', view: 'Overview' },
  },
  {
    op: 'layout',
    does: 'arrange the diagram: a flow or a grid of equal cells, a band per layer, zones around their shapes, connectors led round what is in their way; warns about what is left; with "connectorsOnly" tidies the connectors alone and moves no shape',
    fields: ['layer', 'shapes', 'direction', 'strategy', 'spacing', 'force', 'connectorsOnly', 'connectors'],
    signature:
      'layer (default: every layer), shapes [two or more ids or labels: only those are arranged, among themselves, and nothing else moves; not with layer], ' +
      `direction: ${LAYOUT_DIRECTIONS.join('|')} (default ${LAYOUT_DIRECTIONS[0]}), ` +
      `strategy: ${LAYOUT_STRATEGY_NAMES.map((name) => `${name} (${LAYOUT_STRATEGIES[name].use})`).join(' | ')} (default ${DEFAULT_LAYOUT_STRATEGY}), ` +
      'spacing {rank, node}, force: true (arrange even a diagram the check finds nothing wrong with; without it such a diagram is left as it is), ' +
      'connectorsOnly: true (no shape moves: the connectors are tidied as Tidy the connectors does in the app with nothing selected; ' +
      'not with layer, shapes, direction, strategy, spacing or force; the answer names the connectors that changed in rerouted and says the counts), ' +
      'connectors [ids, one or more, no labels; only with connectorsOnly: true: these alone are tidied, given up whole as when they are selected in the app, and every other one stands]',
    example: { op: 'layout' },
  },
  {
    op: 'fix',
    does: 'cure what the check finds, with no shape moved and no word changed: other sides, bend points, a label moved along its line, an empty first layer taken out; says what stays and why',
    fields: ['everywhere', 'kinds'],
    signature:
      'everywhere: true (every diagram of the document, not one), ' +
      `kinds [only these: ${CURED_KINDS.join(', ')}] (default: all of them)`,
    example: { op: 'fix', everywhere: true },
  },
  {
    op: 'alignShapes',
    does: 'line shapes up on one side or through their middles, or space them evenly, as Align and Space evenly do in the app; only their places change',
    fields: ['shapes', 'how'],
    signature:
      'shapes! [two or more ids or labels; three or more to space evenly], how!: left|right|top|bottom (that side of every shape on one line) | ' +
      'centre|middle (their middles on one line up and down | across) | spreadAcross|spreadDown (equal gaps left to right | top to bottom; the outer two stay)',
    example: { op: 'alignShapes', shapes: ['Orders', 'Payments', 'Shipping'], how: 'left' },
  },
  {
    op: 'setScenario',
    does: 'make a scenario, or change the one with that id or name: what enters, the told path step by step, what is different, what should hold, the changes to try',
    fields: ['scenario', 'name', 'about', 'load', 'starts', 'steps', 'changes', 'expects', 'whatIfs', 'addWhatIf', 'addStep', 'setStep', 'removeSteps', 'removeWhatIf', 'clock', 'index'],
    signature:
      'scenario! (its id or name; a new name makes it, a built-in one is copied into the document), name, about, load: one|stream, ' +
      'starts [a shape, or {at, when (seconds), count, kind, label (what the piece of work is called, 80 characters at most), diagram (the sub-diagram the shape is in)}], ' +
      'steps [a hop as text "A -> B", or {hop or hops [..] (a connector: "A -> B", its id or label, {from, to, back, label, diagram}, {connector, back, label, diagram} or, as stored, {edge, back, label, diagram}), say (the caption), title, at (a shape a caption points at), ' +
      `notes (for the presenter), startsAgain: true (${STARTS_AGAIN_MEANS}), shows [shapes that come onto the stage with the step] (${SHOWS_ADDS}), looks [{node, label, state, style: {fill}} or {node, asDrawn: true}] (${LOOKS_WORN}), lights [{node} or {connector: "A -> B"}] (${LIGHTS_BESIDE}), diagram (the sub-diagram the step is in),` + ' shot ("whole" or a camera, as stored), id (kept for the step; unique in the scenario; default st1, st2…)}], ' +
      'changes [{shape or connector or concept (or, as stored, target), set {run properties}, from, until (seconds), say, diagram (the sub-diagram the shape or connector is in)}], ' +
      'expects [{measure: done|failed|dropped|open|leadTime|leadTimeSlow|waiting|line|busy|cost|costPerDone|tokens|peopleTime|touches|laps|longestWait|doneShare|escaped, at (a shape), is: under|over, value, say, diagram (the sub-diagram the shape is in)}], ' +
      'whatIfs [{name (1 to 60 characters, unique in the scenario), about, changes [a change as above, or a ready-made one: {preset: "Twice the work"|"A second reviewer"|"No human review"|"A slower model"|"Free their place while waiting for people"} or {preset: "Skip it", at (a shape), diagram (the sub-diagram that shape is in)}], id}] (24 at most, 40 changes in each; a name that stays keeps its id; ' +
      'a ready-made change is worked out from the numbers in force where it is put: the changes before it in its what-if, else the scenario\'s own changes, else what is drawn), ' +
      'addWhatIf {name, about, play (the id of the thing to try that made it, as the text of a run gives it), changes (as above), id} (ONE what-if added, or the one of that name changed; the scenario\'s others are left alone; ' +
      'a scenario that holds 24 takes no more: nothing is dropped, say that it is full; also taken as one change with "play" beside it, the line a run\'s text gives for a thing to try: {preset, at, play}; not together with the whole list), ' +
      'addStep {a step as in steps, after (the step it follows: its number, 1 the first, or its id; 0 puts it first; left out: after the last)} (ONE step added, the others left alone), ' +
      'setStep {step! (its number or its id), the fields of a step to replace (null takes one off), after} (ONE step changed or moved: what is not given stays, its id, notes, shot, shows, looks, lights and startsAgain too), ' +
      'removeSteps [a step by its number or its id] (50 at most; all found or none removed), removeWhatIf (the name or the id of a what-if, or a list of them; all found or none removed) ' +
      '(none of addStep, setStep, removeSteps together with steps, nor removeWhatIf with whatIfs; in one operation the order is remove, change, add, and every number means the story as it was before it; ' +
      'the result says in "say" what was done and the ids of all steps in order), ' +
      'clock {day: 0 Monday..6 Sunday, hour: 0..24, lasts (seconds; 0 = until the work has ended), seed}, index (its place among the scenarios). A list given replaces the whole list. ' +
      'A step on a connector that is not there is refused; one that cannot happen on the drawing comes back as a warning. ' +
      'A document holds 200,000 hops and 200,000 starts over all its scenarios: send many pieces of work with "count" or "load": "stream". ' +
      'A story goes inside a shape step by step: a step is looked for in the diagram its hop names, else the one the step names, else the operation\'s, and when it is in none of these, in the one diagram of the document where it is (a warning then says which); a story that stays outside lets the inside run by itself',
    example: { op: 'setScenario', scenario: 'Order to ledger', steps: [{ hop: 'API gateway -> Orders', say: 'The order arrives.' }, { hop: 'Orders -> Payments', say: 'It is paid.', notes: 'Say who pays.' }], whatIfs: [{ name: 'Two at payments', changes: [{ shape: 'Payments', set: { workers: 2 } }] }] },
  },
  {
    op: 'removeScenario',
    does: 'remove a scenario of the document (takes no "diagram")',
    fields: ['scenario'],
    signature: 'scenario! (its id or name)',
    example: { op: 'removeScenario', scenario: 'Checkout' },
  },
  {
    op: 'setMovie',
    does: 'make a movie of a story or of a run, a film with its camera, as "Make a movie of this story" makes it in the app; or rename a movie and set its opening, ending, picture and captions (takes no "diagram")',
    fields: ['movie', 'story', 'run', 'make', 'name', 'mode', 'shape', 'opening', 'ending', 'captions', 'addMark', 'setMark', 'removeMarks'],
    signature:
      'movie! (the name to make it under, or the name or id of one that is there), story or run (a scenario by its name or id) with make: auto (made anew where it is there), ' +
      'name (a new name), mode: 3d|2d, shape: 16:9|1:1|9:16, opening and ending (seconds, 0 to 30), captions: false (true shows them again); ' +
      'one of addMark { at: start|end|{ step: number or id, part: 0 to 1 }|{ time: seconds }, view: whole|step|{ position, target }|{ frame: [shapes], viewpoint: iso|top|front|side }|{ saved: a saved view }, ' +
      'way: cut, seconds, then: orbit|follow, orbit: { about: a shape, degreesPerSecond } }, setMark { mark: its number in the film or id, and what changes }, removeMarks [numbers or ids]',
    example: { op: 'setMovie', movie: 'Launch film', story: 'Checkout', make: 'auto' },
  },
  {
    op: 'removeMovie',
    does: 'remove a movie of the document (takes no "diagram")',
    fields: ['movie'],
    signature: 'movie! (its id or name)',
    example: { op: 'removeMovie', movie: 'Launch film' },
  },
  {
    op: 'adoptWhatIf',
    does: 'write every change of a what-if into the shapes and connectors it names, and remove the what-if; the result says what was written, as the app says it (a what-if that names nothing that is there stays, and the result says so; takes no "diagram")',
    fields: ['scenario', 'whatIf'],
    signature: 'scenario! (its id or name), whatIf! (the id or name of one of its what-ifs)',
    example: { op: 'adoptWhatIf', scenario: 'Checkout', whatIf: 'Two at payments' },
  },
  {
    op: 'setWorkKind',
    does: 'add a kind of work of the document\'s own, or change it (takes no "diagram")',
    fields: ['id', 'name', 'color', 'glyph'],
    signature: 'id! (lower case with dashes: tax-form), name (singular, lower case: "tax form"), color, glyph (an icon name: file-text, git-pull-request, wrench…)',
    example: { op: 'setWorkKind', id: 'tax-form', name: 'tax form', color: 'yellow', glyph: 'file-text' },
  },
  {
    op: 'removeWorkKind',
    does: 'remove one of the document\'s own kinds of work; what named it goes back to its default (takes no "diagram")',
    fields: ['id'],
    signature: 'id!',
    example: { op: 'removeWorkKind', id: 'parcel' },
  },
  {
    op: 'setFactory',
    does: 'what holds for the whole document as a factory: its office hours (when shapes whose hours are "office" work) and the first page of its design document (who it is for, who prepared it, an introduction). "picture" is still taken from an older script and changes nothing: whether the findings about running a drawing are listed is read from what it holds (takes no "diagram")',
    fields: ['office', 'cover', 'picture'],
    signature:
      'office {from, to (hours of the day, 0..24), weekends}, ' +
      `cover {for (Prepared for, ${COVER_LIMITS.for} characters at the most), by (Prepared by, ${COVER_LIMITS.by}), intro (Introduction, ${COVER_LIMITS.intro}; it keeps its line breaks)}: a part that is left out stays, "" takes it off, picture (true|false)`,
    example: { op: 'setFactory', office: { from: 8, to: 18, weekends: false } },
  },
  {
    op: 'markIntended',
    does: 'mark as intended every finding it can',
    fields: [],
    signature: `no field: every finding under To fix that can be left as it is gets the fact "intended.<its code>": "yes" on its shapes, in every diagram, beside their other facts. Never marked: a finding that will not run, one about a scenario, an idea, one at a shape that holds ${FACTORY_LIMITS.facts} facts. Answers "ids" (the shapes written), "marked" (how many findings), "left" (the code and place of the first ${MOST_IDS_SHOWN} that stay) and a sentence; where nothing can be marked it marks nothing and says why. One undo takes it back (takes no "diagram")`,
    example: { op: 'markIntended' },
  },
  {
    op: 'setDecision',
    does: 'record a decision on the drawing (what was decided, why, what else was considered, what follows), or with "decision" change the one of that tag: a part that is left out stays, "" takes why, follows, by or on off, [] the options. The outline lists the decisions with their tags, D1, D2 …',
    fields: ['decision', 'title', 'state', 'replacedBy', 'why', 'considered', 'follows', 'by', 'on', 'shapes', 'connectors'],
    signature:
      'decision (the tag "D2" or the id of the one to change; left out: a new one), title (what was decided, 140 characters at the most), state: decided|proposed|replaced, replacedBy (a tag, with the state replaced), ' +
      'why and follows (1,200 each), considered [an option in words (140), or {what, why (400)}; eight at the most], by (who decided, 80), on (a day as 2026-11-27), ' +
      'shapes [ids or labels] and connectors [ids, labels or {from, to}] that it is about, 24 together at the most, of "diagram" or of the main one (neither: the whole drawing). ' +
      'A part that is too long, or that holds a mark that nobody sees (a zero-width letter, a mark that turns the writing), is refused',
    example: { op: 'setDecision', title: 'Every order comes in through the gateway', why: 'One place for keys and limits.', shapes: ['API gateway'] },
  },
  {
    op: 'removeDecision',
    does: 'take a decision off the drawing; its number is not given again (takes no "diagram")',
    fields: ['decision'],
    signature: 'decision (its tag, as in "D2", or its id)',
    example: { op: 'removeDecision', decision: 'D1' },
  },
  {
    op: 'setPhase',
    does: 'make a phase of the drawing (a step of a plan: the drawing as of today, the pilot, the goal), after the last one or at "index"; or with "phase" rename the one of that id or name, move it or say what it is. A name that a phase has already finds that phase. The answer gives its id, p1, p2 … (takes no "diagram")',
    fields: ['phase', 'name', 'index', 'about'],
    signature:
      `name (of a new phase, or with "phase" its new name: ${LIMITS.phaseName} characters at the most, and no two phases have the same), phase (the id or the name of the one to change), ` +
      `index (its place in the order, 0 is the first; left out: a new phase goes last), about (one sentence on what it is, ${LIMITS.phaseAbout} characters at the most; "" takes it off). A drawing has ${LIMITS.phases} phases at the most`,
    example: { op: 'setPhase', name: 'Pilot' },
  },
  {
    op: 'removePhase',
    does: 'take a phase away. Nothing of the drawing is deleted: what came in with the phase comes in with the next one. With "into" it is merged into the phase before or after it, and what is then in no phase is deleted; the answer names it (takes no "diagram")',
    fields: ['phase', 'into'],
    signature: 'phase! (its id or its name), into: before|after (left out: nothing is deleted)',
    example: { op: 'removePhase', phase: 'Pilot' },
  },
]

/** The rules that hold for every operation, in the fewest words that are still exact. */
export const OPS_RULES = [
  'A shape is named by its id (n4) or its label ("API gateway"); a layer by its id (l2) or its name; a connector by its id (e3), its label, or { "from": …, "to": … }. A reference must fit exactly one thing.',
  'Give a thing an id of your own ("id": "pay-eu" on addShape, addLayer, connect, createSubDiagram), used once in its diagram, and name it by that in the batch and later: a letter, then letters, digits, "_", "-", "." and ":", 64 at most. Without one it gets n1, e1, l1, g1 …, given back in the results. An id that the same batch removed stays in use until the batch has ended: to change the picture alone, updateShape with artSvg; to put another thing under the id, send a second batch.',
  'A batch is applied as a whole or not at all; a refusal names the operation by its position.',
  'Every operation except removeScenario, setMovie, removeMovie, adoptWhatIf, setWorkKind, removeWorkKind, setFactory, markIntended, removeDecision, setPhase, removePhase, which are about the whole document, takes "diagram": "<sub-diagram id or name>" to work inside the diagram a shape explodes into (setSettings: for "background" alone).',
  'Colours are #rrggbb or a name: white, smoke, slate, ink, red, orange, yellow, green, teal, sky, blue, violet, pink (fills); ink, white, slate, red, orange, yellow, green, teal, blue, violet, pink or auto (lines, outlines, text).',
  'Positions are the centre of a shape on its layer: x runs right, z runs down the page. One unit is about a pixel; a box is 160 x 80; the grid is 20. The catalogue gives the size of every kind and concept.',
  'A zone holds the shapes whose centre is inside it: put a shape in with "in": "<zone>" on addShape or updateShape. layout keeps a zone and its shapes together.',
  'To change many things by a rule ("every database", "all connectors into a queue") use updateWhere, not one updateShape per shape: it is one step, and it says how many matched.',
  'layout places shapes and picks connector sides; it does not route around everything. Its warnings say what is left (a connector through a shape, two on one line, a label on a shape): fix after it cures most of that and moves no shape; for the rest updateShape position, or updateConnector fromSide / toSide / waypoints.',
  'How a factory behaves in a run is its "factory" fields, not its labels: on a shape who works there, how many at once, how long, how a visit can end; on a connector whether it is a hand-off (flow), a call, uses or a relation (link). Times are seconds, money dollars, shares 0 to 1 (the share of a hand-off is a weight: 1 and 3 send a quarter one way and three quarters the other). A shape made from a concept already has sensible numbers: set only what differs.',
  'A path is told as a scenario (setScenario) whose steps are hops along connectors that exist; removing a shape or a connector takes it out of the scenarios too.',
  'A story goes inside a shape by naming the connectors of the diagram inside it, as steps like any other, after the step that arrives at the shape: no "diagram" is needed while a connector is in one diagram only (else put "diagram" on that step or hop, never on the whole setScenario). A story that stays outside lets the inside run by itself.',
  'To try a change without changing the drawing, add a what-if to the scenario (setScenario "addWhatIf": a name and changes, or a ready-made one by "preset") and run the scenario with it; adoptWhatIf writes a what-if into the drawing. "whatIfs" replaces the whole list: use it only to give the list anew, with the ones it has.',
] as const

/**
 * The rules of `OPS_RULES` that are about one operation, by the operation that says them. `listed` is the line
 * of the list of all operations that says what those rules are about and ends with the operation to ask for.
 */
const RULES_WITH: ReadonlyArray<{ op: OpName; rules: readonly string[]; listed?: string }> = [
  { op: 'updateWhere', rules: [OPS_RULES[7]], listed: 'Many changes by one rule: ask for updateWhere.' },
  { op: 'layout', rules: [OPS_RULES[8]], listed: 'What layout leaves to you: ask for layout.' },
  { op: 'setFactory', rules: [OPS_RULES[9]], listed: 'The "factory" field of a shape or connector in a run: ask for setFactory.' },
  { op: 'setScenario', rules: [OPS_RULES[10], OPS_RULES[11], OPS_RULES[12]], listed: 'Paths, stories inside a shape, what-ifs: ask for setScenario.' },
  { op: 'adoptWhatIf', rules: [OPS_RULES[12]] },
]

/** The rules of the list of all operations: those that no single operation says, then the lines that name where the others are. */
const rulesListed = (): string[] => [
  ...OPS_RULES.filter((rule) => !RULES_WITH.some((one) => one.rules.includes(rule))),
  ...RULES_WITH.flatMap((one) => (one.listed === undefined ? [] : [one.listed])),
]

/** One operation as text: what it does, its fields and one example. */
const opEntry = (doc: OpDoc, indent: string): string[] => [`${indent}${doc.op}: ${doc.does}.`, `${indent}  ${doc.signature}`, `${indent}  ${JSON.stringify(doc.example)}`]

/** The most letters of a line `does` that the short list prints whole. */
const LISTED_WHOLE = 150

/** Where a line `does` says which command of the page does the same: ", as Group does in the app". */
const AS_ON_THE_PAGE = /, as [^,:;]* (?:in the app|pane does)(?=[,:;]|$)/

/**
 * What an operation does, as the short list says it: whole where it is short, else its first clause without what
 * stands in brackets. What the page calls it is left out: whoever reads this list has no page before them.
 */
function doesInBrief(does: string): string {
  const said = does.replace(AS_ON_THE_PAGE, '')
  return said.length <= LISTED_WHOLE ? said : said.replace(/ \([^()]*\)/g, '').split(/[:;.] /)[0]
}

/** The rules of every batch and one line for each operation: the first answer about the vocabulary. */
export function opsInBrief(indent = ''): { rules: string; operations: string } {
  return {
    rules: rulesListed().map((rule) => `${indent}- ${rule}`).join('\n'),
    operations: OPS.map((doc) => `${indent}${doc.op}: ${doesInBrief(doc.does)}`).join('\n'),
  }
}

/** The vocabulary as text: one entry per operation, with its fields and one example. */
export function opsReference(indent = ''): string {
  return OPS.flatMap((doc) => opEntry(doc, indent)).join('\n')
}

/**
 * The vocabulary a piece at a time. With no name: the rules of every batch, a line for each operation that has
 * rules of its own, then every operation in one line. With the name of an operation: that operation whole, as
 * `opsReference` writes it, and under it the rules that are about it. A name that is no operation is refused as
 * `applyOps` refuses it, with the nearest name and the names there are; the name is shown cut and in quotes.
 */
export function opsAsked(name?: string): string {
  if (name === undefined) return `Rules\n${rulesListed().map((rule) => `- ${rule}`).join('\n')}\n\nOperations\n${OPS.map((doc) => `${doc.op}: ${doc.does}.`).join('\n')}`
  const doc = OPS.find((one) => one.op === name)
  const names = OPS.map((one) => one.op)
  if (doc === undefined) throw new Error(`There is no operation called ${show(name)}.${name.length > LONGEST_SHOWN ? '' : didYouMean(name, names)} Operations: ${names.join(', ')}.`)
  const own = RULES_WITH.find((one) => one.op === name)?.rules ?? []
  return [...opEntry(doc, ''), ...(own.length === 0 ? [] : ['Rules', ...own.map((rule) => `- ${rule}`)])].join('\n')
}
