# Threat modelling

The shapes of a threat model: data flow diagrams with trust boundaries, process flow diagrams and attack trees.

**When to use it.** To find what can go wrong in a system: where data crosses a trust boundary and how an attacker could reach a goal. For a freer drawing, see
Architecture.

**How the shapes go together.** Flows join Processes, Data stores and External entities and cross a Trust boundary, a dashed frame, or a Trust boundary line.
Marks stand on shapes; the Legend explains them. An attack tree's goal needs all under it (AND) or any one (OR).

- Pack `threat`: 13 shapes, all in the category Architecture (`superglass catalogue --group Architecture`).
- In the app: the Library, under Threat modelling.
- From a terminal: `superglass catalogue --pack threat` prints this page.
- By id: `superglass add-shape <diagram> --concept threat-external-entity`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "threat-external-entity" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md),
  [Data platforms](../data-platforms/README.md), [Google Cloud services](../gcp/README.md), [Network](../network/README.md),
  [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md).
- These 13 look the same in every [icon set](../README.md#an-icon-set): 6 are plain outlines with their names, 5 are the pack's own pictures, and no set has a
  picture of the 2 zones.
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here takes no part when a diagram runs.

- **External entity** (`threat-external-entity`): A person or a system outside the model that the team does not control.
  - Outline: box. Also found in the app by: interactor.
- **Threat model process** (`threat-process`): Code that handles data, in a data flow diagram.
  - Outline: ellipse. Label: Process. Also found in the app by: dfd.
- **Multi-process** (`threat-multi-process`): Several processes drawn as one, in a data flow diagram: its own diagram can stand inside it.
  - Outline: its own picture. Also found in the app by: dfd subprocess.
- **Threat model data store** (`threat-data-store`): Where data rests, in a data flow diagram: two lines with its name between them.
  - Outline: its own picture. Label: Data store. Also found in the app by: dfd.
- **Trust boundary** (`threat-trust-boundary`): A zone of trust, in a data flow diagram: what stands inside it is trusted alike.
  - Outline: zone, which holds other shapes. Also found in the app by: dmz perimeter privilege.
- **Trust boundary line** (`threat-trust-line`): A trust boundary drawn as a line that flows cross, in a process flow diagram.
  - Outline: its own picture. Label: Boundary. Also found in the app by: pfd divider.
- **Asset mark** (`threat-asset`): Marks where something worth protecting is kept or passes.
  - Outline: box. Label: A01.
- **Security control mark** (`threat-control`): Marks where a control guards a shape or a boundary.
  - Outline: box. Label: C01. Also found in the app by: countermeasure safeguard.
- **Threat actor mark** (`threat-actor`): Marks what an attacker of one kind can reach.
  - Outline: box. Label: TA01. Also found in the app by: attacker adversary.
- **Threat model legend** (`threat-legend`): The key to the marks: one row for each, with what it stands for.
  - Outline: zone, which holds other shapes. Label: Legend.
- **AND node** (`threat-and`): A goal of an attack tree that needs every way under it.
  - Outline: its own picture. Label: AND.
- **OR node** (`threat-or`): A goal of an attack tree that any one way under it reaches.
  - Outline: its own picture. Label: OR.
- **Attack step** (`threat-step`): One concrete thing an attacker does: a leaf of an attack tree.
  - Outline: box. Label: Step. Also found in the app by: leaf.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
