# People

The people of a software factory by role: developer, product person, user, reviewer, on-call engineer, domain owner.

**When to use it.** When you want to show who takes part and in which role: who asks for the work, who builds it, who approves it and who is called when
production breaks.

**How the shapes go together.** Take a reviewer for whoever approves a change, a human in the loop for whoever an agent waits on, and a domain owner where one
named person must see every change to a sensitive area. A person fits any role that has no shape of its own.

- Pack `people`: 9 shapes, all in the category People (`superglass catalogue --group People`).
- In the app: the Library, under People.
- From a terminal: `superglass catalogue --pack people` prints this page.
- By id: `superglass add-shape <diagram> --concept developer`, or [the operation](../../docs/api.md#operations) `{ "op": "addShape", "concept": "developer" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but User has the same outline: person.

- **Developer** (`developer`): Someone who writes and reviews code.
  - Also found in the app by: engineer programmer coder dev.
- **Product person** (`product-person`): Someone who decides what gets built and why.
  - Label: Product. Starts work when a diagram runs. Also found in the app by: pm manager owner.
- **Person** (`person`): A person involved in a step.
  - Also found in the app by: human someone.
- **User** (`user`): Someone using the system.
  - Outline: standing figure. Starts work when a diagram runs. Also found in the app by: actor customer role.
- **Reviewer** (`reviewer`): Someone who reviews and approves changes.
  - Ends as approved or changed when a diagram runs. Also found in the app by: approver.
- **On-call engineer** (`on-call`): Whoever is paged when production breaks.
  - Label: On call. Also found in the app by: oncall pager sre ops.
- **Human in the loop** (`human-in-the-loop`): A person who approves, corrects or unblocks the work of agents.
  - Ends as approved, changed or rejected when a diagram runs. Also found in the app by: hitl approval review.
- **Domain owner** (`domain-owner`): The named person who must see any change to a sensitive area: sign-in, money, schemas, migrations.
  - Ends as approved or changed when a diagram runs. Also found in the app by: codeowner approver steward.
- **Factory engineer** (`factory-engineer`): Someone who builds and tunes the factory itself: its skills, prompts, gates and budgets.
  - Also found in the app by: platform harness devex.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
