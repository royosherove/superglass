// Schematic: the grammar in words, written from the generator's own tables and from what a run measured.
//
//   node scripts/themes/schematic.mjs --style > builtin/schematic/GRAMMAR.md
//
// The generator (scripts/themes/schematic.mjs) calls styleOf() with its constants, its tables and its pictures,
// so every count, colour and list in the text is that run's. What is written here by hand is what a table
// cannot say: what a frame is called and stands for, and why a rule is as it is. A frame with no words here
// stops the run.

/** Each frame in the order of the text: how it is drawn, and what it is. */
const FRAME_WORDS = {
  hexagon: ['upright hexagon', 'an agent'],
  person: ["person: a head on rounded shoulders, one outline (C4's person)", 'a person'],
  stadium: ['stadium, 3 wide to 2 deep', 'a step of work'],
  signal: ["signal: flat back, pointed front (a schematic's port)", 'a trigger'],
  diamond: ["diamond (the flow chart's decision)", 'a gate: it decides, or lets a change through or stops it (a decision, a suite of tests)'],
  callout: ['callout, its corner drawn down', 'a channel: where something is said'],
  window: ['window: box with a title rule', "a screen people open and work in: a harness in the model's pen, an app in the plain one"],
  chip: ['chip: box with four cut corners', 'a model'],
  component: ['component: box with two lugs (UML)', 'an extension'],
  sheet: ['sheet with a turned corner', 'a document, a piece of work'],
  chevron: ['chevron', 'a stage of a pipeline'],
  shield: ['shield', 'a safeguard'],
  box: ['box', 'a system: software that runs somewhere'],
  node: ['node: box with its top and side showing (UML deployment)', 'an environment: where software runs'],
  drum: ['drum', 'a store'],
  pipe: ['pipe: the drum laid along the flow', 'a queue'],
}
/** The frames that are this set's own use of a plain shape, learned once; the others are a trade's own symbol. */
const OWN_FRAMES = { hexagon: 'the hexagon (an agent)', stadium: "the stadium (the flow chart's start and end; here a step under way)", chip: 'the chip' }
/** Signs that are an object rather than a symbol, and stay because they are the usual sign for their word. */
const OBJECTS_LEFT = ['hammer', 'moon', 'graduation-cap', 'gavel', 'stamp', 'signpost-big', 'handshake', 'milestone']

const code = (text) => `\`${text}\``
const list = (items) => items.join(', ')
const fixed = (n, digits = 1) => n.toFixed(digits)
const tally = (items, key) => {
  const out = new Map()
  for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item])
  return out
}

/** The text. `facts`: the generator's constants (`is`), its tables (`tables`), its pictures and what it measured. */
export function styleOf({ is, tables, pictures, pens, pensApart, squint, bytes, drawnAs }) {
  const { FAMILY, KIND_FRAME, FRAME_OF, WHO_OF, TRANSIENT, HEIGHT, KINDS, SAME_THING, NEVER_DRAWN, PLAIN, SIGNS_BY_RULE, ALIKE } = tables
  const byId = new Map(pictures.map((p) => [p.id, p]))
  const frames = Object.keys(FRAME_WORDS)
  for (const p of pictures) if (!(p.frame in FRAME_WORDS)) throw new Error(`scripts/themes/schematic-style.mjs has no words for the frame "${p.frame}"`)
  for (const frame of frames) if (!pictures.some((p) => p.frame === frame)) throw new Error(`scripts/themes/schematic-style.mjs has words for the frame "${frame}", which no concept has`)
  const inFamily = tally(pictures, (p) => p.group)
  /** Two files are one picture when frame, pen, line and sign are the same: they differ by their footprint alone. */
  const distinct = new Set(pictures.map((p) => `${p.frame} ${p.who} ${p.transient} ${p.sign}`)).size
  const files = new Set(pictures.map((p) => p.svg)).size
  const harnesses = inFamily.get('Harnesses')?.length ?? 0
  const differs = pictures.filter((p) => p.sign !== p.named)
  const out = []
  const say = (...lines) => out.push(...lines)

  say(
    '# Schematic: a technical line set',
    '',
    'Every concept is an outlined frame with one line symbol in it, as on a drawing-office sheet. Four answers make',
    'a picture, and each has one channel of its own:',
    '',
    '| Channel | Says | Comes from |',
    '|---|---|---|',
    "| **Frame** (the outline) | what the thing is | the catalogue's kind, else the family (`KIND_FRAME`, `FAMILY`, `FRAME_OF`) |",
    "| **Pen** (the line's colour, and its plate) | who does the work | the family, with a written list of exceptions (`FAMILY`, `WHO_OF`) |",
    '| **Line** (solid or dashed) | how long it lives | a written list (`TRANSIENT`) |',
    "| **Sign** (the symbol inside) | which one it is | `scripts/themes/glyphs.json`, shared by every generated set; this set's own rules where it draws another (`KINDS`, `NEVER_DRAWN`, `SIGNS_BY_RULE`) |",
    '',
    `Made by \`scripts/themes/schematic.mjs\` into \`builtin/schematic/iconSet/\` (${pictures.length + drawnAs.files} files, ${Math.round(bytes / 1024)} KB; ${files === pictures.length ? 'no two files are the same' : `${files} different files`},`,
    `and ${distinct} pictures differ by frame, pen, line or sign); no file is drawn by hand. A new concept needs a line in`,
    'glyphs.json and nothing in the generator, unless one of the checks below stops the run and says which rule its',
    'sign breaks.',
    '',
    '## The picture, back to front',
    `1. **Block**: the frame's outline grown ${is.BLOCK_GROW} units, filled with the pen: unseen in plan, the walls in 3D. \`data-raise="0"\`.`,
    '2. **Plate**: the frame, filled with the plate tint and stroked with the pen. `data-role="body"`, `data-raise="1"`.',
    '3. **Parts**, on one frame only (the two lugs of a component): plate tint, pen line, `data-raise="2"`.',
    "4. **Rules**, where the frame has them (title rule, turned corner, a node's faces, the rim of a drum, the mouth of a pipe): pen, no fill.",
    '5. **Sign**: one path, ink, no fill.',
    '',
    '## Line',
    `One weight for everything: **${is.PEN_WIDTH} units**, round caps and joins (${fixed(is.PEN_WIDTH * 0.4)} px at 40% zoom). The frame's centre line`,
    `stands ${is.INSET} units inside the footprint, so the line's outer edge is the footprint's edge. Two corners: a plain`,
    `corner has radius **${is.CORNER}**; a corner made by a cut, a fold or the edge of a solid (a chip's corners, a turned`,
    `corner, every corner of a node, a lug, a callout's point) is sharp, radius **${is.SHARP}**. A radius that is the frame`,
    "itself is its own (callout 10, shield 16, a person's shoulders).",
    '',
  )

  // ---- frames
  const own = Object.keys(OWN_FRAMES)
  say(
    '## Frames: what the thing is',
    `${frames.length} of them, each a symbol an engineer has seen, none made up for one concept. ${frames.length - own.length} are a trade's own`,
    `(flow chart, UML, C4, schematic). ${own.length} are this set's use of a plain shape and are learned once: ${list(Object.values(OWN_FRAMES))}.`,
    '',
    '| Frame | Is | Who gets it | Stands |',
    '|---|---|---|---|',
  )
  for (const frame of frames) {
    const members = pictures.filter((p) => p.frame === frame)
    const who = []
    const loose = []
    for (const [family, mine] of tally(members, (p) => p.group)) {
      const all = inFamily.get(family).length
      if (mine.length === all) who.push(family)
      else if (FAMILY[family].frame === frame) who.push(`${family} (${mine.length} of ${all})`)
      else loose.push(...mine.map((p) => code(p.id)))
    }
    say(`| ${FRAME_WORDS[frame][0]} | ${FRAME_WORDS[frame][1]} | ${list([...who, ...loose])} | ${HEIGHT[frame]} |`)
  }
  const kindsOf = (frame) => Object.entries(KIND_FRAME).filter(([, f]) => f === frame).map(([kind]) => kind)
  const familyKinds = Object.entries(FAMILY).flatMap(([family, { kinds }]) => Object.entries(kinds ?? {}).map(([kind, frame]) => `in ${family} a ${kind} is a ${frame}`))
  say(
    '',
    "**The rule, in this order.** (1) An exception written in `FRAME_OF`. (2) The catalogue's kind where it says what",
    `the thing is: ${list([...new Set(Object.values(KIND_FRAME))].map((frame) => `${kindsOf(frame).join(' and ')} a ${frame}`))}.`,
    `(3) The family's frame for that kind, where the family has one (\`kinds\`: ${list(familyKinds)}).`,
    `(4) The family's frame. The same rule serves all ${Object.keys(FAMILY).length} families.`,
    '',
    `**The exceptions** (${Object.keys(FRAME_OF).length}), made by four rules. The plain member of a doer's family is that doer wherever it is`,
    'filed. In CI/CD and in Work and code only a stage of the line or a piece of work has the family\'s frame; the',
    'system that runs the line, watches it or keeps the work is a box (a watcher that starts a run, as `listener` and',
    "`monitor` do, is a trigger and keeps its family's signal). What holds state is a drum. And a thing filed in a",
    'family for what it is used with, not for what it is, has the frame of what it is.',
    '',
    '| Concept | Frame | Why |',
    '|---|---|---|',
  )
  for (const [id, [frame, why]] of Object.entries(FRAME_OF)) say(`| ${code(id)} | ${frame} | ${why} |`)

  // ---- pens
  const count = (who) => pictures.filter((p) => p.who === who).length
  say(
    '',
    '## Pen: who does the work',
    `${Object.keys(pens).length - 1} pens and one alarm. A reader learns them once: where is the model, where are the people.`,
    '',
    '| Pen | Line | Plate | Means | Concepts | By family | By concept (`WHO_OF`) |',
    '|---|---|---|---|---|---|---|',
  )
  for (const [who, pen] of Object.entries(pens)) {
    const families = Object.entries(FAMILY).filter(([, f]) => f.who === who).map(([family]) => family)
    const ids = Object.entries(WHO_OF).filter(([, [w]]) => w === who).map(([id]) => id)
    say(`| ${pen.name} | \`${pen.line}\` | \`${pen.plate}\` | ${pen.means} | ${count(who)} | ${families.length > 6 ? 'every other family' : list(families) || 'none'} | ${list(ids) || 'none'} |`)
  }
  say('', drawnAs.words)
  const range = (key) => {
    const values = Object.values(pens).map((pen) => pen.seen[key])
    return `${fixed(Math.min(...values))} to ${fixed(Math.max(...values))}`
  }
  const byLight = Object.values(pens).sort((a, b) => b.at[0] - a.at[0])
  const alarm = pens.alarm
  say(
    '',
    '**One rule for the exceptions:** a step, a gate, a trigger or a safeguard takes the pen of who does it, decides',
    "it, fires it or works it. So `incoming-email` is a person's as `chat-message` is (someone writes it), `kill-switch`",
    'is a person\'s (the catalogue: "a way for a person to stop" the line) and `llm-gateway` is plain code (routing,',
    'keys, quotas and logging in front of the models). **Red is for a fault and nothing else**: `rollback`, the remedy,',
    'is plain code again. Nothing else is green, so green is the one mark for "a model works here". No pen is a',
    "brand's colour.",
    '',
    `- **Line**: the pens step in lightness (OKLCH ${list(byLight.map((pen) => `${pen.at[0]} ${pen.name}`))}): the plainest pen is the`,
    `  lightest and recedes. On its plate ${range('plate')} : 1, on paper ${range('paper')}, on the navy ${range('navy')}.`,
    `  The generator fails under ${is.MIN_CONTRAST} : 1 on any of the three.`,
    `- **Plate**: the pen's hue, stepping down from the plainest: lightness ${list(Object.values(pens).filter((pen) => pen !== alarm).map((pen) => `${pen.on[0]} ${pen.name}`))}.`,
    `  The alarm's is the one plate that is not pale (${alarm.on[0]}, chroma ${alarm.on[1]}, turned towards orange), so a fault and a`,
    '  person are not one pink at a squint. The plate is opaque, so the drawing carries its own sheet onto any',
    "  stage. It is the body: a shape's fill colour recolours the plate, never the line.",
    `- **Ink** (sign): \`${is.INK}\`, the navy of the stage, ${fixed(Math.min(...Object.values(pens).map((pen) => pen.seen.ink)))} : 1 or more on every plate (the generator fails under ${is.MIN_INK_CONTRAST}).`,
    `- **For a reader who does not tell red from green**, and in grey: the nearest two pens are ${fixed(pensApart.full.by)} apart`,
    `  (OKLab x 100) with full colour vision (${pensApart.full.pair}), ${fixed(pensApart.deuteranopia.by)} with deuteranopia (${pensApart.deuteranopia.pair}) and ${fixed(pensApart.protanopia.by)} with`,
    `  protanopia (${pensApart.protanopia.pair}), simulated after Machado, Oliveira and Fernandes; another simulation gives a little`,
    `  less, so read these as about ${Math.floor(Math.min(pensApart.deuteranopia.by, pensApart.protanopia.by))}. Any two pens differ by ${fixed(pensApart.lightness, 3)} of lightness or more and the nearest two`,
    `  plates are ${fixed(pensApart.plates.by)} apart, so a grey print keeps an order (the plate says it more plainly than the line).`,
    `  The generator fails under ${is.PENS_APART.full}, under ${is.PENS_APART.blind}, under ${is.LIGHTNESS_STEP} and under ${is.PLATES_APART}. The person's pen is orchid (hue ${pens.person.at[2]}), not rose`,
    `  (350), which a deuteranope sees as the slate (2.2 apart). It goes no further towards`,
    '  violet, where it would gain one more unit, because pink is a person and violet a model in the two sets that',
    "  ship beside this one (Notation's and Slate's colours): one colour, one meaning across the sets. The pen is",
    '  seldom alone in saying who works: a person is also the bust, an agent the hexagon, a model the chip. It is',
    `  alone for the ${Object.keys(WHO_OF).filter((id) => !['agent', 'model'].includes(id)).length} other concepts of \`WHO_OF\` (a step, a gate, a trigger, a safeguard), and there the plate's`,
    '  lightness says it a second time.',
    '',
    '## Line: how long it lives',
    `A frame is **dashed** when the thing lives for one run and is then gone, and it stands one step (${is.HEIGHT_STEP}) lower:`,
    `${list(Object.keys(TRANSIENT).map(code))}. The outline and the frame's rules are dashed alike (they are the same line`,
    `of the same thing): dashes ${is.DASH.on} and gaps ${is.DASH.off}, middle to middle, evened out along each line so none is cut short;`,
    `with the round ends that is ${is.DASH.on + is.PEN_WIDTH} of line and ${is.DASH.off - is.PEN_WIDTH} of plate, about a quarter of the edge bare. The plate keeps its full`,
    'edge under the dashes, so on the navy the silhouette stays whole and the plate shows between them: that is',
    'meant. A sign is never dashed, and a dash means nothing else. The catalogue has no field for this: the list is',
    "in the generator (`TRANSIENT`), with the catalogue's own words as the reason.",
    '',
  )

  // ---- signs
  const steps = is.GLYPH_STEPS
  const px = (p) => (p.side / Math.max(p.w, p.d)) * 32
  const bySide = steps.map((step) => {
    const members = pictures.filter((p) => p.side === step)
    const sorts = [...tally(members, (p) => `${p.w} x ${p.d} ${p.frame}`)].sort((a, b) => b[1].length - a[1].length).map(([sort, mine]) => (mine.length > 1 ? `${mine.length} ${sort}s` : `${code(mine[0].id)}`))
    return { step, members, sorts }
  })
  const short = pictures.filter((p) => p.side < is.GLYPH_SHARE * Math.max(p.w, p.d) - 1e-9)
  const shortBy = [...tally(short, (p) => `${p.w} x ${p.d} ${p.frame}`)].map(([sort, mine]) => `the ${sort}${mine.length > 1 ? 's' : ''} (${list(mine.map((p) => code(p.id)))}: ${fixed(px(mine[0]))} px)`)
  const reached = pictures.filter((p) => !short.includes(p))
  const weights = pictures.map((p) => p.weight)
  say(
    '## Sign and name',
    `One lucide icon per concept, ${is.PEN_WIDTH}-unit line, centred on the frame's free face (below a title rule, behind a`,
    "signal's point, under a drum's rim, clear of a turned corner, on a person's body). It says what the concept is,",
    'never whose product it is. The name is always under the picture (no `data-label`); nothing is written on the',
    'plate.',
    '',
    `**Size.** The sign is **${steps[0]} units square**. Where ${steps[0]} would be under ${is.GLYPH_SHARE * 100}% of the picture's longer side, it`,
    `is ${steps.slice(1).join(' or ')}: the smallest step that reaches that share for which the frame has room (the step's whole square`,
    `${is.BOX_CLEAR} units clear of every line of the frame). Today ${list(bySide.map(({ step, members }) => `${members.length} signs are ${step}`))}; the larger ones:`,
    ...bySide.slice(1).map(({ step, sorts }) => `- ${step}: ${list(sorts)}`),
    '',
    `The line stays ${is.PEN_WIDTH} at every size. At 32 px on the longer side (the rail, the pick list) a sign is then ${fixed(Math.min(...reached.map(px)))} px`,
    `or more, except where the frame has no room for a larger step: ${list(shortBy)}.`,
    '',
    `**Weight.** The sign's line covers between ${fixed(is.SIGN_WEIGHT.least * 100)}% and ${fixed(is.SIGN_WEIGHT.most * 100)}% of its square; today ${fixed(Math.min(...weights) * 100)}% to ${fixed(Math.max(...weights) * 100)}%.`,
    'A lighter sign looks unfinished in its frame, a heavier one clots at 40%. A dense sign drawn at a larger step',
    `opens up, since the line stays ${is.PEN_WIDTH}.`,
    '',
    `**Room.** The middle of the sign's line stays ${is.GLYPH_CLEAR} units from the middle of any line of its frame (a line and a`,
    `half of plate between them); today the nearest is ${fixed(Math.min(...pictures.map((p) => p.room)))}.`,
    '',
    `**Which sign.** The shared table's, except for ${differs.length} of the ${pictures.length} concepts, each by a rule of the generator.`,
    '',
    `**Products of one kind carry signs of one family** (\`KINDS\`). The ${harnesses} harnesses are one green window and the ${KINDS['a CI/CD system']?.of.length ?? 0}`,
    'CI/CD systems one box, so there the sign is all that parts them. It says the kind (something typed, something',
    'of an editor), never whose product it is; the name under the picture says which product; and each product has',
    'a sign of its own, so two of a kind side by side are still two pictures. Every harness has a kind, and a',
    "product whose sign is not of its kind's family is refused. (The four kinds of harness are the four Notation",
    'has.)',
    '',
    '| Kind | Its signs are | Products and their signs |',
    '|---|---|---|',
    ...Object.entries(KINDS).map(([kind, { says, of }]) => `| ${kind} | ${says} | ${list(of.map((id) => `${code(id)} ${byId.get(id).sign}`))} |`),
    '',
    `One pair is one picture on purpose, in two sizes (\`SAME_THING\`): ${list(SAME_THING.map(([a, b, why]) => `${code(a)} and ${code(b)} (${why}; ${byId.get(a).w} x ${byId.get(a).d} and ${byId.get(b).w} x ${byId.get(b).d}, as their tiles are)`))}.`,
    '',
  )
  const never = pictures.filter((p) => p.named in NEVER_DRAWN && p.sign === NEVER_DRAWN[p.named][0])
  say(
    `**One mark for each doer** (\`NEVER_DRAWN\`, ${never.length} signs): a robot's head is a face and a brain is anatomy standing for`,
    "AI. An agent is this set's own hexagon, drawn small; a model is the chip, drawn small (`cpu`); a person is `user`.",
    ...Object.entries(NEVER_DRAWN).map(([named, [sign, why]]) => `- ${code(named)} is drawn as ${code(sign)}: ${why} (${list(never.filter((p) => p.named === named).map((p) => code(p.id)))}).`),
    `The plain member of a doer's family carries that mark, which is its own frame drawn small (\`PLAIN\`: ${list(Object.entries(PLAIN).map(([id, sign]) => `${code(id)} ${sign}`))}).`,
    '',
    `**The lines of \`SIGNS_BY_RULE\`** (${Object.keys(Object.assign({}, ...Object.values(SIGNS_BY_RULE))).length}), under the rule that refuses the table's sign; each has its reason beside it in the`,
    'generator, and `--table` shows each sign next to the table\'s.',
    ...Object.entries(SIGNS_BY_RULE).map(([rule, lines]) => `- ${rule}: ${list(Object.entries(lines).map(([id, [sign]]) => `${code(id)} ${sign}`))}.`),
    '',
    'The rules in a line each: no balloon in a balloon, window or screen in a window, chip in a chip, sheet on a',
    'sheet, person on a person, shield on a shield or store in a store; no fishing hook, ear, telescope, stethoscope,',
    'microscope, flask, lorry, bank, scales or siren; no letter and no digit (a mark of notation, as # § / ! { }, is',
    'a sign); in a frame where a concept carries the small hexagon, no sign that is a hexagon or a ring of its size.',
    '',
    '## 3D',
    "`data-height` is the frame's (table above) and says how long the thing stays: what passes through lies low",
    `(${Math.min(...Object.values(HEIGHT))}), a step of work or a part 16, what does the work or stands guard 24, what keeps things ${Math.max(...Object.values(HEIGHT))}; a dashed thing`,
    `one step lower. ${new Set(Object.values(HEIGHT)).size} heights and their lowered steps, no other. The plate stands one step above the block, so`,
    "in the app the walls are the pen's colour and the top is the drawing; rules and sign lie on the plate.",
    '',
  )

  // ---- footprint
  const kept = pictures.filter((p) => p.w === p.tile[0] && p.d === p.tile[1]).length
  const sizes = (frame) => list([...tally(pictures.filter((p) => p.frame === frame), (p) => `${p.w} x ${p.d}`)].sort((a, b) => b[1].length - a[1].length).map(([size, mine]) => `${size} (${mine.length})`))
  say(
    '## Footprint',
    "The viewBox of the concept's picture in `tiles/`, turned towards the frame's own proportions by no more than",
    `${is.FOOTPRINT_GIVE * 100}% of a side (\`FIT\`), so the members of a frame are one shape in a few sizes; ${kept} of the ${pictures.length} keep the tile's`,
    `footprint unchanged, and there are ${new Set(pictures.map((p) => `${p.w}x${p.d}`)).size} footprints in all. Nothing is shallower than ${is.MIN_DEPTH}. A box, a sheet, a callout,`,
    "a signal, a shield and a node keep their tile's proportions; the others:",
    `- a hexagon is 104 wide to 110 deep: ${sizes('hexagon')};`,
    `- a person 6 to 7: ${sizes('person')};`,
    `- a step 3 to 2: ${sizes('stadium')};`,
    `- a window 150 x 106: ${sizes('window')};`,
    `- a chip is square: ${sizes('chip')};`,
    `- a component 11 to 9: ${sizes('component')};`,
    `- a stage no wider than 124 to 72 deep: ${sizes('chevron')};`,
    `- a drum 8 to 9 and at least 100 deep, for its rim, the sign and the room between them: ${sizes('drum')};`,
    `- a pipe ${is.MIN_DEPTH} deep where the tile allows: ${sizes('pipe')};`,
    `- a diamond ${is.DIAMOND} square, the one size every gate has (under that its slopes close on the sign; a suite of tests has a`,
    `  100-unit tile, which allows no more); where the tile is too shallow it keeps the tile's width: ${sizes('diamond')}.`,
    '',
    'A region (any zone) has no file: the app keeps it a region in every theme.',
    '',
    '## What the generator refuses',
    'It writes nothing when any of these fails, and writes the same bytes at every run:',
    `- a pen under ${is.MIN_CONTRAST} : 1 on its plate, on paper or on the navy; the ink under ${is.MIN_INK_CONTRAST} : 1 on a plate; two pens under ${is.PENS_APART.full}`,
    `  apart, or under ${is.PENS_APART.blind} for a reader without the green or the red cone; two pens under ${is.LIGHTNESS_STEP} of lightness apart;`,
    `  two plates under ${is.PLATES_APART} apart;`,
    '- two concepts with the same sign in the same frame, whatever the pen, unless they are the one thing filed',
    '  twice (`SAME_THING`);',
    "- a harness with no kind; a product whose sign is not of its kind's family; a kind whose members come out in",
    '  two frames (`KINDS`);',
    `- two pictures under ${is.TOO_ALIKE} apart at a squint (\`scripts/themes/schematic-squint.mjs\`): at 40% zoom two of one`,
    `  frame and one pen, at 32 px any two (\`ALIKE\` would name an allowed pair and ${ALIKE.length ? `names ${ALIKE.length}` : 'is empty'});`,
    `- a sign whose line comes within ${is.GLYPH_CLEAR} units of a line of its frame, middle to middle, or reaches off the plate,`,
    "  measured on what the app's own parser and relief make of the sign;",
    `- a sign lighter than ${fixed(is.SIGN_WEIGHT.least * 100)}% or heavier than ${fixed(is.SIGN_WEIGHT.most * 100)}% of its square;`,
    '- a sign that its frame already is (`FRAME_IS`), an object of another trade (`PROPS`), a letter or a digit',
    "  (`LETTERS`), the agent's outline beside the agent's mark (`LIKE_THE_AGENT`);",
    "- a line of `SIGNS_BY_RULE` that names the table's own sign, or a concept twice;",
    `- a footprint more than ${is.FOOTPRINT_GIVE * 100}% from its tile; a sign that does not load; a table naming a concept that is not one.`,
    '',
    '## Never',
    '- A face, a mascot, a sparkle, an object drawn for charm or taken from another trade; a logo, a trademark, a',
    "  brand's own colour. The one figure is the person's frame, the actor of an architecture diagram, and `user`,",
    "  the same bust drawn small, is the person's mark.",
    '- A second line weight, a gradient, a shadow, a solid colour fill on the plate; a dash that does not mean "one run".',
    '- A second accent in one picture, a pen outside the four, a word, a letter, a digit or a badge in the picture.',
    '- A frame invented for one concept, or a sign scaled to fit one: the size is the frame\'s, never the concept\'s.',
    "- An outline that means another thing in a set that ships beside this one. The railed box (the flow chart's",
    '  predefined process) is a product or a service in Notation: it is not drawn here, and a suite of tests is',
    '  a gate, the diamond, as it is in Notation.',
    '',
  )

  // ---- measured
  const left = OBJECTS_LEFT.flatMap((sign) => pictures.filter((p) => p.sign === sign).map((p) => `${code(p.id)} ${sign}`))
  const view = (v) => `least ${fixed(v.least, 2)}, median ${fixed(v.median, 2)}; the closest: ${list(v.closest.map(([by, pair]) => `${pair} ${fixed(by, 2)}`))}`
  say(
    '## Measured, and what is left',
    '- **Told apart.** Every picture is drawn as the stage shows it at 40% and at 32 px on its longer side, on paper',
    "  and on the navy, from the app's own parser and relief, blurred by 2 px, and given its nearest neighbour among",
    '  all the others (OKLab x 100, mean over the cell; read the order, not the decimals;',
    `  \`node scripts/themes/schematic-squint.mjs\` prints the same for any folder). ${distinct} pictures for ${pictures.length} concepts:`,
    '  the one pair above is left out.',
    `  At 40%: ${view(squint.zoom)}.`,
    `  At 32 px: ${view(squint.icon)}.`,
    `- **Signs that are an object rather than a symbol**, and stay: ${list(left)}.`,
    '  Each is the usual sign for its word; none has a better one that loads.',
    "- **Placed by the grid, not by its ink.** A sign is centred by lucide's 24-unit grid, as lucide balances it",
    `  (a play triangle sits right of its box's middle on purpose); the room it needs is kept by the ${is.GLYPH_CLEAR}-unit rule.`,
    '- **No sign is turned** to read along the flow: `split` and `git-fork` point up.',
    '- `--table` prints one line per concept (frame, pen, line, sign and the table\'s sign where it differs, size,',
    "  the sign's square and weight, how near it comes to its frame); `--near` prints the nearest pairs.",
    '',
  )
  return out.join('\n')
}
