// Notation: the grammar in words. `grammar(facts)` answers the text of GRAMMAR.md in the pack (Markdown).
//
// scripts/themes/notation.mjs calls it with its tables, its limits and what the run has just measured, so every
// table, list of concepts, count and measure in the text is the generator's own and cannot fall behind the
// pictures. What is written here by hand is what a table cannot say: why a rule is as it is. A sentence that a
// change of a table could make false is written only while the facts bear it out (the conditions below).

const code = (text) => `\`${text}\``
const list = (items) => items.join(', ')
const size = ([w, d]) => `${w} x ${d}`
const fixed = (value, digits = 1) => value.toFixed(digits)
/** "3.35 to 3.39", or the one value where the two ends print the same. */
function range(values, digits) {
  const [lo, hi] = [fixed(Math.min(...values), digits), fixed(Math.max(...values), digits)]
  return lo === hi ? lo : `${lo} to ${hi}`
}
/** A Markdown table. */
function rows(head, body) {
  const line = (cells) => `| ${cells.map((cell) => String(cell).replaceAll('|', '\\|')).join(' | ')} |`
  return [line(head), line(head.map(() => '---')), ...body.map(line)].join('\n')
}
/** Items grouped under a key, in the order the keys first come. */
function grouped(items, key) {
  const groups = new Map()
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item])
  return groups
}

export function grammar({ manifest, pictures, concepts, zones, drawnAs, table, colours, tables, limits, median, asItIs, alike, twoNames, wide, narrow }) {
  const { SIDES, FAMILIES, KIND_SAYS, ROWS, OWN, NEVER_DRAWN, TURNED, SIGNS, SAME_SIGN, TWINS, HARNESS_KINDS, CONTAINERS, LADDER } = tables
  const L = limits
  const byId = new Map(concepts.map((c) => [c.id, c]))
  const signed = concepts.filter((c) => c.name)
  const plain = concepts.filter((c) => !c.name)
  const inContainer = (container) => concepts.filter((c) => c.container === container)
  const colourOf = (side) => `${SIDES[side].colour} ${code(colours[side].fill)}`
  const pct = Math.round(L.TOLERANCE * 100)
  /** A picture of the pack in a cell: its file in the pack's folder of pictures, at a share of its size, so that pictures keep their proportions. */
  const picture = (c, share = 0.45) => `<img src="${pictures}/${c.id}.svg" width="${Math.round(c.w * share)}" alt="${c.id}" title="${c.title}">`
  /** The member that shows a container in the legend: its plain one where it has one, else the first in the catalogue that has the container's own size. */
  const example = (name) => {
    const [members, [w, d]] = [inContainer(name), CONTAINERS[name].own]
    return members.find((c) => !c.name) ?? members.find((c) => c.w === w && c.d === d) ?? members[0]
  }
  /** The concept that shows a side in the legend: the first of the side's first family. */
  const sideExample = (side) => {
    const family = Object.keys(FAMILIES).find((name) => FAMILIES[name].side === side)
    return concepts.find((c) => c.side === side && c.family === family) ?? concepts.find((c) => c.side === side)
  }
  const out = []
  const say = (...text) => out.push(...text, '')

  /* ------------------------------------------------------------------ head */

  say(`# ${manifest.name}`)
  say(manifest.about)
  say(
    `A notation in the manner of BPMN, C4 and network symbols, for all ${concepts.length} concepts that have a picture. It has three channels: the **outline** (the container) says who does the work or what the thing is, the **colour** says which side of the factory, the **white sign** says which one. A reader learns the ${Object.keys(CONTAINERS).length} outlines and the ${Object.keys(SIDES).length} colours once (sections 1 and 2 are that legend) and then reads any diagram.`,
  )
  say(
    'Everything in this folder but `README.md` is written by `scripts/themes/notation.mjs`, the pictures in `' + pictures + '/` too, from the tables in that script and from what it measures when it runs (the sentences are in `scripts/themes/notation-grammar.mjs`). Nothing here is drawn or counted by hand. To change a picture, change a table and run the script; `node scripts/themes/notation.mjs --check` says whether this folder is what the script makes. Every rule below that says "the run stops" is a check in the script: when it fails, nothing is written. A name in `CAPITALS` is the table of the script that holds the rows.',
  )

  /* ------------------------------------------------------- 1. the outlines */

  say('## 1. The outline: who does the work, or what the thing is (`CONTAINERS`)')
  const containerRows = (tells) =>
    Object.entries(CONTAINERS)
      .filter(([, row]) => row.tells === tells)
      .map(([name, row]) => [`**${name}**`, inContainer(name).length ? picture(example(name)) : '', row.outline, row.says, row.upright ? `${size(row.own)} lying, ${size(row.upright)} upright` : size(row.own), row.height, inContainer(name).length])
  const containerHead = ['Container', 'For example', 'Outline', 'Says', 'Size', 'Stands', 'In the pack']
  say('Who does the work:')
  say(rows(containerHead, containerRows('who')))
  say('What the thing is:')
  say(rows(containerHead, containerRows('what')))
  const capabilities = concepts.filter((c) => c.family === 'Extensions' && c.container === 'task').map((c) => c.title)
  const checks = ['lint', 'security-scan'].filter((id) => byId.get(id)?.container === 'stage').map((id) => byId.get(id).title)
  say('Three things the outlines do not say, so that nobody reads them in:')
  say(
    [
      `- **The rounded box is a unit that runs when it is called.** In a workflow that is a step, and plain code does it unless its colour says a person does. In the Extensions family it is a capability an agent calls on (${list(capabilities)}): the same box in the knowledge ${SIDES.knowledge.colour}.`,
      `- **A stage is a step of a pipeline, a diamond is a gate of its own.** ${checks.length ? `${checks.join(' and ')} pass or stop a change as a test does, and they are chevrons because a pipeline runs them among its stages; a` : 'A'} suite of tests and a decision are diamonds because a diagram draws them as a gate the flow goes through.`,
      '- **Size is not rank.** A container has its one size (section 7 has the few steps); rank is said by height.',
    ].join('\n'),
  )
  say(`Zones (the ${zones} regions of the catalogue) have no file: the app keeps a zone a region.`)

  /* -------------------------------------------------------- 2. the colours */

  say('## 2. The colour: which side of the factory (`SIDES`)')
  say(
    rows(
      ['Colour', 'For example', 'Side', 'Says', 'Families', 'Concepts'],
      Object.entries(SIDES).map(([side, row]) => [
        colourOf(side),
        sideExample(side) ? picture(sideExample(side)) : '',
        side,
        row.says,
        list(Object.entries(FAMILIES).filter(([, family]) => family.side === side).map(([name]) => name)),
        concepts.filter((c) => c.side === side).length,
      ]),
    ),
  )
  const facts = Object.values(colours)
  say(
    `A side has a hue and a chroma; its lightness is found, not chosen: the lightest colour of the hue on which white stands ${L.WHITE_ON_FILL} : 1. So the ${facts.length} have one luminance: white reads ${range(facts.map((f) => f.white), 2)} : 1 on each, each stands ${range(facts.map((f) => f.navy), 2)} : 1 on the navy and ${range(facts.map((f) => f.paper), 2)} : 1 on paper, and in a grey print all of them are one grey (${range(facts.map((f) => f.grey), 0)} of 255). The run stops under ${L.WHITE_LEAST} (white on a colour) or ${L.STAGE_LEAST} (a colour on a stage). The ${SIDES.control.colour} is a dark orange, nearly brown: with a white sign on it and the navy behind it there is no lighter one. That is the price of white signs.`,
  )
  say(
    `**Colour is a second reading, never the only one.** It mostly repeats what the outline says (a hexagon is ${SIDES.agents.colour}, a bust is ${SIDES.people.colour}) and adds something only for a step, a gate and a trigger, where it says who does it, who decides, or **which side the event comes from** (a circle is ${SIDES.control.colour} when the factory's own machinery fires it, ${SIDES.people.colour} when a person does, ${SIDES.delivery.colour} when it comes from the delivery line, ${SIDES.agents.colour} from an agent, ${SIDES.knowledge.colour} from the files an agent reads). It cannot be the only thing that tells two concepts apart: ${SIDES.delivery.colour} and ${SIDES.plain.colour}, ${SIDES.models.colour} and ${SIDES.knowledge.colour}, ${SIDES.control.colour} and ${SIDES.safety.colour} are one colour to a red-green colour-blind reader (about one man in twelve), and all of them are one grey in print. For that reader the outline, the sign and the name carry everything. So the run stops on two concepts that are **one picture but for the colour**, whether the sign is the same or two signs that are one drawing at 40% (section 5). ${
      TWINS.length ? `Allowed (${code('TWINS')}): ${TWINS.map(([a, b, why]) => `${a} and ${b}, ${why}`).join('; ')}.` : 'No pair is allowed (`TWINS` is empty).'
    }`,
  )
  say("A picture has two colours: its side's and white. There is no shade, no tint, no outline.")
  say(drawnAs)

  /* ------------------------------------------------- 3. which outline */

  say('## 3. Which outline a concept gets')
  say("Asked of every concept, in this order; the first answer stands. The facts are the catalogue's own (`src/model/defaults.ts`): the family a concept is filed in and the basic shape it has there.")
  const byRow = concepts.filter((c) => ROWS[c.id]?.container)
  const byKind = concepts.filter((c) => !ROWS[c.id]?.container && FAMILIES[c.family].byKind?.[c.kind])
  const byShape = concepts.filter((c) => !ROWS[c.id]?.container && !FAMILIES[c.family].byKind?.[c.kind] && KIND_SAYS[c.kind])
  say(`**1. Has it a row of its own?** ${code('ROWS')} names the container of ${byRow.length} concepts, each with its reason (section 4).`)
  say(`**2. Does its family draw this basic shape for another sort of thing?** (${code('FAMILIES[…].byKind')}: ${byKind.length} concepts.)`)
  say(
    rows(
      ['Family', 'Basic shape', 'Container', 'Why', 'Concepts'],
      Object.entries(FAMILIES)
        .filter(([, family]) => family.byKind)
        .map(([name, family]) => [
          name,
          list(Object.keys(family.byKind)),
          list([...new Set(Object.values(family.byKind))]),
          family.why,
          list(byKind.filter((c) => c.family === name).map((c) => c.id)) || '(none today)',
        ]),
    ),
  )
  say(
    `**3. Does its basic shape say what it is?** (${code('KIND_SAYS')}: ${byShape.length} concepts.) ${[...grouped(Object.entries(KIND_SAYS), ([, container]) => container)].map(([container, kinds]) => `A ${kinds.map(([kind]) => kind).join(' or ')} is a ${container}`).join('. ')}. (The catalogue's cloud is "an agent or an external system": question 2 has made it an agent in the Agents family already.)`,
  )
  say(`**4. Otherwise the family's container** (${code('FAMILIES')}, all ${Object.keys(FAMILIES).length}):`)
  say(rows(['Family', 'Container', 'Side'], Object.entries(FAMILIES).map(([name, family]) => [name, family.container, family.side])))

  /* ------------------------------------------------------------ 4. ROWS */

  say('## 4. The rows the tables do not decide (`ROWS`)')
  say(
    `A step, a gate and a trigger take the colour of **who does, decides or fires it**, and a trigger named after a thing of another family is on that family's side. A few concepts are another sort of thing than their family and their basic shape say. ${Object.keys(ROWS).length} rows, each with its reason; an empty cell is what the tables of section 3 (the outline) and section 2 (the colour) say.`,
  )
  say(
    rows(
      ['Concept', 'Outline', 'Colour', 'Why'],
      [...grouped(Object.entries(ROWS), ([, row]) => `${row.container ?? ''}|${row.side ?? ''}|${row.why}`).values()].map((group) => [list(group.map(([id]) => id)), group[0][1].container ?? '', group[0][1].side ?? '', group[0][1].why]),
    ),
  )
  if (byId.has('evaluator') && !ROWS.evaluator) {
    say(`(The evaluator stays on the ${byId.get('evaluator').side} side, as its family is: the catalogue says "tests, evals or a model acting as judge", so it is not always a model.)`)
  }

  /* ------------------------------------------------------------ 5. the sign */

  say('## 5. One pen: the sign and the rules')
  const nearest = [...signed].sort((a, b) => a.clear - b.clear)
  const leastRoom = Object.keys(CONTAINERS)
    .map((name) => [name, Math.min(...inContainer(name).filter((c) => c.name).map((c) => c.clear))])
    .filter(([, room]) => Number.isFinite(room))
    .sort((a, b) => a[1] - b[1])
  const signs = grouped(signed, (c) => c.name)
  say(
    [
      `- The sign is a lucide icon (ISC License, © Lucide Contributors), its 24-unit grid drawn **${L.GLYPH} units across in every container**, never scaled to fit. ${[...TURNED].map(code).join(' and ')} ${TURNED.size === 1 ? 'is' : 'are'} turned a quarter clockwise, so that ${TURNED.size === 1 ? 'it reads' : 'they read'} along the flow (${code('TURNED')}).`,
      `- **One stroke: ${L.STROKE} units**, white, round caps and joins. The container's own marks are rules drawn with the same pen: the two rails of a system, the title rule of a window, the lid of a drum, the far end of a queue, the turned corner of a sheet. They read as the sign does, ${L.WHITE_ON_FILL} : 1, which a darker shade of the colour did not. The lid is shallow, and the queue's far end is the whole ellipse of the drum's end, just inside the face: both belong to the container, where an arc alone stood beside the sign like a bracket.`,
      `- **One room.** A sign keeps **${L.CLEARANCE} units** clear of its container's outline and rules and ${L.ON_FACE} units of face around it; the run stops under either. The nearest today: ${list(nearest.slice(0, 4).map((c) => `${c.id} ${fixed(c.clear)}`))}. The least room by container: ${list(leastRoom.map(([name, room]) => `${name} ${fixed(room)}`))}.`,
      `- **One weight.** The length of a sign's line stays between ${L.LIGHTEST} and ${L.HEAVIEST} times the median of the pack (${fixed(median, 0)} units: ${fixed(L.LIGHTEST * median, 0)} to ${fixed(L.HEAVIEST * median, 0)}); outside it the run stops. ${asItIs.length} signs are kept outside, each with its reason (${code('AS_IT_IS')}): ${[...asItIs].sort((a, b) => a.line - b.line).map((row) => `${code(row.name)} (${fixed(row.line, 0)} units; ${list(row.of)}): ${row.why}`).join('. ')}.`,
      `- **A sign never draws its own container** (${code('OWN')}, below): no hexagon on a hexagon, person or part of a body on a bust, balloon on a balloon, screen or window on a window, chip on a chip, drum on a drum, sheet on a sheet, shield on a shield. The run stops; the concept takes another sign, or none where it is the plain member of its class. ${plain.length} are plain: **${list(plain.map((c) => c.id))}**.`,
      `- **Never drawn at all** (${code('NEVER_DRAWN')}): ${Object.entries(NEVER_DRAWN).map(([name, why]) => `${code(name)} (${why})`).join(', ')}. Section 8 says what the list is for.`,
    ].join('\n'),
  )
  say(rows(['Container', 'Signs that draw its outline (a trailing * is "any name that begins so")'], Object.entries(OWN).map(([name, names]) => [name, list(names.map(code))])))

  say(
    `**The same sign is the same thing, in two roles** (${code('SAME_SIGN')}). Every sign that stands for more than one concept, anywhere in the pack, is named there with what the same thing is and for exactly which concepts; any other repeat stops the run. There are ${Object.keys(SAME_SIGN).length}:`,
  )
  say(rows(['Sign', 'Is', 'Stands for'], Object.entries(SAME_SIGN).map(([name, row]) => [code(name), row.is, Object.entries(row.of).map(([id, role]) => `${id} (${byId.get(id)?.container}: ${role})`).join('; ')])))
  const gateways = ['tool-gateway', 'llm-gateway', 'gateway'].map((id) => byId.get(id)).filter(Boolean)
  if (gateways.length === 3 && new Set(gateways.map((c) => c.container)).size === 1) {
    say(
      `**A gateway carries the sign of what it is the door to**: tools (${code(gateways[0].name)}), models (${code(gateways[1].name)}); the general-purpose one, of Architecture, ${code(gateways[2].name)}. All three are ${gateways[0].container}s: ${CONTAINERS[gateways[0].container].outline}.`,
    )
  }
  const harnesses = concepts.filter((c) => c.family === 'Harnesses')
  say(
    `**A harness's sign says its kind, its name says which product** (${code('HARNESS_KINDS')}). The ${harnesses.length} harnesses are one ${list([...new Set(harnesses.map((c) => `${SIDES[c.side].colour} ${c.container}`))])} each, whatever the product. A harness with no kind, or with a sign that is not of its kind's family, stops the run.`,
  )
  say(rows(['Kind', 'Its sign says', 'Harnesses (sign)'], Object.entries(HARNESS_KINDS).map(([kind, row]) => [kind, row.says, list(row.of.map((id) => `${id} (${code(byId.get(id)?.name)})`))])))

  const kin = twoNames.filter((pair) => pair.same)
  const notKin = twoNames.filter((pair) => !pair.same)
  const pairOf = ({ a, b }) => `${a.id} and ${b.id}`
  say(
    [
      `- **Told apart at 40%.** Every sign is drawn as the app draws it at 40% (${fixed(L.GLYPH * 0.4, 0)} px across, pen ${fixed(L.STROKE * 0.4)} px), softened by ${fixed((L.BLUR / L.SUB) * 0.4)} px and compared with every other sign in the same container (1: the same drawing). In one container and one colour the run stops at **${fixed(L.ALIKE_STOP, 2)}** and prints from ${fixed(L.ALIKE_SHOWN, 2)} (${alike.length} pairs today; the closest: ${list(alike.slice(0, 5).map((pair) => `${pairOf(pair)} ${fixed(pair.value, 2)}`))}). In one container and two colours it stops at **${fixed(L.ALIKE_BUT_COLOUR, 2)}**: one picture but for the colour. (The critic who proposed the check measured 0.80 as "one drawing" on a 52-unit sign; on this one, with the same pen, the same pairs read 0.03 to 0.04 higher, and the two stops stand as much higher.) ${code('NOTATION_ALIKE=name,name node scripts/themes/notation.mjs')} prints these figures for any lucide names, to choose a sign before the run stops on it.`,
      `- Printed and not a stop: two names that are one drawing at 40% (${fixed(L.ALIKE_BUT_COLOUR, 2)} and over) in one colour and two outlines, which a reader may take for one sign in two roles; the outline tells each pair apart. ${twoNames.length} today. ${kin.length} are one thing in two roles and may stay (${code('KINDRED')}): ${kin.map((pair) => `${pairOf(pair)} (${pair.same})`).join('; ')}. ${notKin.length} are not, and are the next to cure when the table is touched: ${list(notKin.map((pair) => `${pairOf(pair)} (${code(pair.a.name)}, ${code(pair.b.name)}: ${fixed(pair.value, 2)})`))}.`,
      '- Two concepts never come out as one picture (same container, side and sign): the run stops.',
      `- Which sign: ${code('scripts/themes/glyphs.json')}, shared by every generated theme (${signs.size} signs for ${signed.length} concepts here). This theme takes ${Object.keys(SIGNS).length} otherwise (${code('SIGNS')}), each with its reason; a row that says what the table says stops the run:`,
    ].join('\n'),
  )
  say(rows(['Concept', 'The shared table', 'Here', 'Why'], Object.entries(SIGNS).map(([id, row]) => [id, table[id]?.glyph ? code(table[id].glyph) : '(no row)', row.sign ? code(row.sign) : 'no sign', row.why])))

  /* ------------------------------------------------- 6. body and face */

  say('## 6. Body, face and a shape recoloured')
  say(
    `Each outline is drawn twice: the **body** is the whole outline (${code('data-role="body"')}, so it takes the shape's colour), the **face** the same outline ${L.RIM} units in, in the side's colour, with the rules and the sign on it (a balloon's face is its box, without the tail). In the theme's own colours the two are one surface. When a shape is recoloured, the user's colour is its rim (and its walls in 3D): the face keeps the side, so the white sign reads ${L.WHITE_ON_FILL} : 1 whatever colour is chosen.`,
  )

  /* ------------------------------------------------- 7. 3D and footprint */

  say('## 7. Standing in 3D, the name, the footprint')
  const heights = [...new Set(concepts.map((c) => c.height))].sort((a, b) => a - b)
  const up = concepts.filter((c) => c.rung > 0)
  const down = concepts.filter((c) => c.rung < 0)
  const lowest = down.filter((c) => c.height === CONTAINERS[c.container].height)
  const sizes = new Set(concepts.map((c) => size([c.w, c.d])))
  const filling = Object.entries(CONTAINERS).filter(([, row]) => row.fills).map(([name]) => name)
  const whole = Object.entries(CONTAINERS).filter(([, row]) => !row.fills)
  const steps = Object.entries(CONTAINERS)
    .map(([name, row]) => {
      const own = new Set([size(row.own), ...(row.upright ? [size(row.upright)] : [])])
      const others = [...grouped(inContainer(name), (c) => size([c.w, c.d]))].filter(([key]) => !own.has(key))
      return [name, others]
    })
    .filter(([, others]) => others.length)
  say(
    [
      `- Heights are a ladder of ${L.RUNG} that says how long a thing stays (${code('LADDER')}). ${Object.entries(LADDER).map(([height, what]) => `**${height}**: ${what} (${list(Object.entries(CONTAINERS).filter(([, row]) => row.height === Number(height)).map(([name]) => name))})`).join('. ')}. One rung up where the catalogue stands a concept at least half as tall again as its basic shape (${list(up.map((c) => c.id))}), one rung down where it stands it at half or less (${list(down.map((c) => c.id))}${lowest.length ? `; ${list(lowest.map((c) => c.id))} ${lowest.length === 1 ? 'is' : 'are'} on the lowest rung already` : ''}). ${heights.length} heights in all: ${list(heights)}. Rank is said by height, never by size.`,
      `- The face stands one step over the body (${code('data-raise="1"')}), so every shape is a plate on a base; nothing else is raised. A person's head stands no higher than the shoulders. The name goes under the picture.`,
      `- **A container has one size.** One that fills its frame (${list(filling)}) takes a step of ${pct}% up or down only where its own size is more than ${pct}% from the concept's picture in ${code('tiles')}, which the owner's diagrams are laid out for: never whatever number fits. One with proportions of its own (${list(whole.map(([name]) => name))}) has one size whatever the tile, and is drawn smaller only where it would stand more than ${pct}% over the tile; a diamond whose tile is too shallow for a square lies along the flow, as far as the tile allows. The sizes in the pack that are not the container's own:`,
    ].join('\n'),
  )
  say(rows(['Container', 'Own size', 'Other sizes in the pack'], steps.map(([name, others]) => [name, CONTAINERS[name].upright ? `${size(CONTAINERS[name].own)}, ${size(CONTAINERS[name].upright)}` : size(CONTAINERS[name].own), others.map(([key, members]) => `${key}: ${list(members.map((c) => c.id))}`).join('. ')])))
  say(
    `${sizes.size} sizes in all. ${wide.length ? `Over the tile by more than ${pct}%: ${list(wide.map((c) => c.id))}.` : `None is over the tile by more than ${pct}%.`} ${
      narrow.length
        ? `${narrow.length} are under ${100 - pct}% of it one way${narrow.every((c) => !CONTAINERS[c.container].fills) ? ', all of them containers with proportions of their own' : ''} (${list(narrow.map((c) => c.id))}).`
        : `None is under ${100 - pct}% of it.`
    }`,
  )

  /* ------------------------------------------------------------ 8. never */

  say('## 8. Never')
  const objects = ['gavel', 'microscope', 'flask-conical', 'hammer', 'truck', 'stethoscope', 'graduation-cap', 'moon', 'plug-zap', 'stamp'].filter((name) => signs.has(name))
  say(
    [
      '- A face, a mascot, a robot head, a part of a body, a sparkle, a shadow, a gradient, an outline, a texture, a shade.',
      `- **An object drawn for charm.** A sign is a symbol of the function, not a thing you could pick up: where the shared table has a pun on a word (the fishing hook), a prop that is a blob at 40% (the telescope) or an accent beside the sign (the rings of a bell, the rays of a siren), this set takes the plain sign. ${code('NEVER_DRAWN')} holds the list, so that it is not left to each review. Kept, as the conventional sign of their function in sets of this kind: ${list(objects.map(code))} (the plug's bolt is the word "power", not an accent).`,
      "- A product's logo or colours: a product has the container of what it is and a sign for what it does.",
      '- A second sign, a corner badge, a sign scaled to fit, a colour outside the table, a container chosen for its looks, a row in `ROWS`, `SIGNS`, `SAME_SIGN`, `AS_IT_IS`, `TWINS` or `KINDRED` without its reason.',
    ].join('\n'),
  )

  /* ------------------------------------------------------------ 9. adding */

  say('## 9. Adding a concept')
  say(
    'A new concept in a known family needs a sign in `glyphs.json` and nothing here. It needs a row in `ROWS` only when its family and its basic shape say the wrong thing about who does it or what it is; a new family needs one line in `FAMILIES`; a new harness its kind in `HARNESS_KINDS`. The generator stops, and says what to do, when a family has no line, when two pictures are one or one but for the colour, when a sign draws its own container, repeats without being the same thing, is one drawing with a neighbour\'s at 40%, is far lighter or heavier than the rest, or comes too near its outline, and when a colour stops reading.',
  )

  /* ----------------------------------------------------- 10. the other sets */

  say('## 10. Beside the other generated sets')
  say(
    [
      `- **Signs.** The generated sets share the sign table (${code('scripts/themes/glyphs.json')}) and each has its own grammar. Many of the reasons in ${code('SIGNS')} are this set's own laws (a sign never draws its container; a repeated sign is the same thing), so another set may rightly take another sign for the same concept. A cure that every set makes the same way belongs in the shared table; its row here then stops the run until it is taken out.`,
      `- **Outlines.** Someone who switches a diagram from one set to another should not see an outline change its meaning. Most of the outlines here are a trade's own symbol and mean what they mean anywhere: the bust, the balloon, the window, the drum, the diamond, the sheet, the chevron, the shield. The ones to compare whenever another set is touched are those a set could give another meaning: the ${CONTAINERS.system.outline.replace(/^a /, '')} (here a system: the flow chart's "predefined process", something defined elsewhere and called by its name), the circle (here an event that starts a run, as in BPMN), the rounded box (here a step or a capability that runs when called, BPMN's task), the hexagon (an agent), the bar with pointed ends (work an agent does) and the plinth (a place where things run).`,
    ].join('\n'),
  )

  /* ------------------------------------------------- 11. every concept */

  say('## 11. Every concept')
  say(`All ${concepts.length}, in the order of the catalogue: the picture, then the outline, the colour and the sign that make it, its size and how tall it stands.`)
  say(rows(['Picture', 'Concept', 'Name', 'Family', 'Outline', 'Colour', 'Sign', 'Size', 'Stands'], concepts.map((c) => [picture(c, 0.35), c.id, c.title, c.family, c.container, `${SIDES[c.side].colour} (${c.side})`, c.name ? code(c.name) : 'none', size([c.w, c.d]), c.height])))

  return out.join('\n').trimEnd() + '\n'
}
