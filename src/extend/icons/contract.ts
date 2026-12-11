import { ROOT_SAYS_LISTED, SET_RULES } from '../../art/check'
import { drawableConcepts, ELSE_FRAME, GRAMMAR_DEFAULTS, grammarFamilies, ICON_FRAMES } from '../../art/grammar'
import { ART_LIMITS } from '../../art/parse'
import { EXTENSION_LIMITS } from '../format'
import grammarAlone from './examples/blueprint-grammar.superglass-ext.json'
import { iconsKind } from './kind'

/**
 * The contract of an icon set's content, in words: the section "An icon set" of docs/extensions.md, and what
 * an agent is answered when it asks how a set of icons is written. It is ALL the chat's agent ever reads of a
 * set, so it says where to begin (a grammar: the whole set in one look) and what a set can never be, and it
 * ends with the one example the kind chooses for it: the grammar alone, as its file has it (the lead's ruling
 * 331 c).
 *
 * Every number and every list is read from the code that holds it (src/art/check.ts, src/art/grammar.ts, the
 * door's bound), so the text cannot say what the check does not hold. Pure, and loaded late: it brings the
 * grammar with it.
 */

const quoted = (words: readonly string[]): string => words.map((word) => `"${word}"`).join(' | ')
const count = (n: number): string => n.toLocaleString('en-US')

export function iconsContractText(): string {
  const concepts = drawableConcepts().length
  return [
    '## An icon set',
    '',
    `An icon set is the pictures that the shapes are drawn with: \`"kind": "${iconsKind.id}", "contract": ${iconsKind.contract}\`. Its "content" gives a "grammar", "pictures", or both; a picture wins for its concept.`,
    '',
    '    "content": {',
    '      "grammar":  { "paper": "#0b3d91", "ink": "#ffffff", "pen": 2, "dash": true, "corner": 4,',
    '                    "frames": { "Agents": "hexagon", "People": "person", "else": "square" }, "sign": "glyph" },',
    '      "pictures": { "inbox": "<svg viewBox=\\"0 0 100 100\\">...</svg>" } }',
    '',
    `**Begin with a grammar.** From it the app draws a picture for every one of the ${concepts} concepts a set can draw, those that come later too, so the set is whole in one look from under 2,000 characters. Add pictures only for the concepts the person names: a few pictures drawn by hand beside the rest are two looks in one drawing.`,
    '',
    '### The grammar',
    '',
    '- "paper": the body of every picture, and "ink": every line and sign on it. Both as "#rrggbb". Required.',
    `  The ink stands ${SET_RULES.contrast} to 1 against the paper at least.`,
    `- "pen": how wide the lines are, 1 to 4 (${GRAMMAR_DEFAULTS.pen} where it is left out).`,
    `- "dash": true draws the line inside the frame in dashes (${GRAMMAR_DEFAULTS.dash} where it is left out).`,
    `- "corner": how round the corners of a square frame are, 0 to 16 (${GRAMMAR_DEFAULTS.corner} where it is left out).`,
    `- "frames": a frame for each family of concepts, and "${ELSE_FRAME}" for every family it does not name ("${GRAMMAR_DEFAULTS.frame}" where nothing says). A frame: ${quoted(ICON_FRAMES)}.`,
    `  The families: ${grammarFamilies().join(', ')}.`,
    `- "sign": "${GRAMMAR_DEFAULTS.sign}" puts the concept's sign in the middle; "none" leaves the frame empty, and is refused where two concepts then come out as one picture.`,
    '',
    '### A picture',
    '',
    `Under the id of a concept (get_catalogue lists them), artwork text: a root \`<svg viewBox="0 0 W D">\` whose children are path, rect, circle, ellipse, polygon, polyline and line, back to front, with colours as "#rgb" or "#rrggbb". \`data-role="body"\` marks the element that takes the shape's own colour: one is required. \`data-raise\` on an element says how high it stands in 3D, and \`data-height\` on the root how tall the shape is.`,
    '',
    `- ${SET_RULES.maxElements} elements at most, sides of ${SET_RULES.minSide} to ${SET_RULES.maxSide} units, ${count(SET_RULES.picture)} characters as the app writes the picture out, and a data-raise of 0 to ${ART_LIMITS.raise}.`,
    `- No group, text, style, image, gradient, mask or transform, no script and no link: the format has no word for one, and a root says nothing but ${ROOT_SAYS_LISTED}.`,
    '- No picture for a zone (it is drawn as a frame), for a shape that stays plain in every set (the C4 model\'s), or for a concept that has its maker\'s own picture: AWS\'s icon is drawn for an AWS service in every set.',
    '- No two pictures of a set are the same picture.',
    `- ${count(concepts)} pictures and ${count(EXTENSION_LIMITS.text[iconsKind.id])} characters at most in the whole set. Send many pictures in several calls: set_extension with "merge": true lays the sent pictures over the set that is kept.`,
    '',
    '### What a set is in the app',
    '',
    'An added set is one more row wherever an icon set is chosen, between the built-in ones and Classic shapes, and it changes no drawing until the person chooses it. A concept the set has not drawn is drawn by its grammar, and by Icon tiles where it has no grammar. A drawing in the set keeps every shape while the set is switched off or taken out: Icon tiles stand in. A drawing names its set in its setting "shapeTheme", and an operation\'s answer calls it a shape theme.',
    '',
    'A shape keeps the colour it was made with. After a change of the grammar\'s "paper" the app offers the person "Repaint this drawing"; tell them so.',
    '',
    '### What a set cannot be',
    '',
    'It cannot restyle a maker\'s own picture, carry a script, a link, an image or a font, bring colours for backgrounds or connectors, or add a concept. Where that is asked, say so and make the nearest set.',
    '',
    `### An example: ${grammarAlone.name}`,
    '',
    '```json',
    JSON.stringify(grammarAlone, null, 2),
    '```',
  ].join('\n')
}
