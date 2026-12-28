# Adding to the app itself: extensions

Read this when the person asks for something the APP should have, not the diagram: "make me a view that lists every
shape with what it costs", "give me a tab that shows where work waits". An **extension** is data that the app
reads (a description), never a program. `superglass extension list` (over MCP: `get_extensions`) names the kinds
this build can add: a **view**, id `view` (a tab of the AI factory beside Build, Story, Simulate, Observe, Bottleneck, Movie and Phases), an
icon set, id `icons` (a new look for the shapes the app already has: it adds no shape),
and a rule, id `rule` (what Build's list flags). The steps are
the same for each kind, and the examples are of a view. What differs for an icon set is said below.

With no terminal, you explain and offer: the person types the commands. Where a step
has a tool, it stands after "Over MCP".

## The path, every time

1. **Read the contract first.** It says every word a description may hold, what a view cannot be yet, and what
   to say then.

   ```bash
   superglass extension contract view
   ```

   Over MCP: `get_extensions` with `"kind": "view"`. With nothing, `get_extensions` (or `superglass extension list`)
   says which kinds can be added, what is built in, what is added and what is offered.

2. **Write the extension to that contract** as a file. The contract's example shows the four fields that are
   the same every time: `"format": "superglass-extension"`, `"version": 1`, `"kind"` and `"contract"`. Yours
   are an id that begins `x-` (32 characters at most), a name of 24 characters at most, one sentence of 120 at
   most that says what it is, and the content.

3. **Try it before you offer it.** The try keeps nothing. It answers "It passes." and what the view would show
   on a diagram's run, or its faults, each in a sentence that names the field and what is allowed: the first
   12, then how many more there are. Mend what the sentences say and try again, until it passes AND shows what
   the person asked for.

   ```bash
   superglass extension try costs.superglass-ext.json --diagram <diagram>   # a diagram of the workspace, by id or name
   ```

   Over MCP: `try_extension` with `"extension"` and `"diagram"`.

4. **Offer it.** A new extension is kept as offered and shows nowhere until the person adds it.

   ```bash
   superglass extension add costs.superglass-ext.json
   ```

   Over MCP: `set_extension` with `"extension"`. The command asks the running app when you give it
   `--server <address>` or nothing, and the card shows at once. With `--dir` it writes the folder, and an open
   page is not told. `contract` asks neither.

5. **Tell the person where the button is**: a card on the stage of the app names what you made, and its button
   "Add to my app" adds it. Say what you made, and what it leaves out when the contract could not say all of
   what was asked.

**A view or a rule can also come in a pack**: the same file, in the pack's folder as
`extensions/<id>.superglass-ext.json`. It is then not offered: the person installs the pack, and the command asks
them for its views and rules. The steps: `extend.md`, "A pack".

## Offer; never accept

The button is the person's. `add` only offers: offer what you made and say where the button is. Do not add an
extension for the person in any way, by an option, by a request or by a file, and do not write the workspace's
folder `extensions/` yourself: what stands on a person's screen is theirs to decide. Over MCP no tool can
accept, and the server refuses the attempt. With the command and over HTTP the rule is yours to keep. At a
terminal the answer of `add` names an option that adds at once: it is for the person at that terminal, never
for you.

## After it is added

- **A change** ("also show the tokens"): send the whole extension again with the same id (`superglass extension add`
  again, or `set_extension`); `superglass extension show x-costs` (`get_extensions` with `"id"`) prints it as it
  is kept. The person sees the change at once, with no button: they said yes to this extension once, and they
  can put the change back.
- **A part of it**, where the kind can (an icon set): `superglass extension add <file> --merge`, or
  `set_extension` with `"merge": true`, lays what you send over what is kept. Without it, what you send
  replaces what is kept.
- **Put back** what was there before the last change, switch or removal: `superglass extension undo x-costs`.
  No tool puts back: with tools alone, send the earlier extension again, or tell the person that the app
  says each change once with the button "Put it back".
- **Switch off, switch on, take out**, when the person asks: `superglass extension off x-costs`, `on x-costs`,
  `remove x-costs`; over MCP `set_extension` with `"id"` and `"on"`, and `remove_extension`. The person can put
  back what was taken out in File, Extensions.
- What is built in cannot be switched off or taken out.

## What differs for an icon set

- **A try shows no picture.** It answers how many shapes the set draws by hand and what draws the rest, and
  with `--diagram` what the shapes of that diagram would be drawn with.
- **An added set changes no drawing until the person chooses it**, where an icon set is chosen.
- **Many pictures go in several calls**, the later ones with `--merge` (`"merge": true`).
- After a change of the grammar's "paper", the app offers the person "Repaint this drawing": tell them so.
- Draw every picture yourself: copy no icon and no logo of a product.
- **An icon set can also come in a pack**: the grammar as `iconSet/grammar.json`, each picture as
  `iconSet/<concept id>.svg`, by the same rules. The steps: `extend.md`, "A pack". One to copy:
  `examples/packs/chalk`.

## What not to promise

A view of contract 1 is a report over a run: a sentence and facts on a card, tables of the shapes that take
part, plates on shapes, a lens. It draws nothing new on the stage, computes nothing the contract has no word
for, and never changes the drawing or a scenario. When the person asks for more than that, follow the
contract's own words: make the nearest view that CAN be made and say in one sentence what is missing; where
nothing near can be made (a button, something that acts), make no view and say what the app has for it instead.
Never press a wish into a table and call it done.

An icon set draws shapes that exist. It adds no shape, it brings no colours for backgrounds or connectors,
and an AWS service keeps AWS's icon in every set. A rule flags shapes by what they are and what they reach.
It mends nothing, it counts nothing, and it says nothing of a connector or of how a run went. Each contract
has its own list of what the kind cannot be: say what is missing, as for a view.

More: `docs/extensions.md` in the Superglass folder holds the same contract and what an extension is. With
tools alone, `get_extensions` says the contract.
