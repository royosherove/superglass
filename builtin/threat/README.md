# Threat modelling

The shapes of a threat model: data flow diagrams with trust boundaries, process flow diagrams and attack trees.

**When to use it.** To find what can go wrong in a system: where data crosses a trust boundary and how an attacker could reach a goal. For a freer drawing, see
Architecture.

**How the shapes go together.** Lines join Processes and External entities and say what data flows. An Asset mark, a Security control mark and a Threat actor
mark stand on the shape they mark; the Legend says what each means. An Attack step is one thing an attacker does.

- Pack `threat`: 7 shapes, all in the category Architecture (`superglass catalogue --group Architecture`).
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
- These 7 look the same in every [icon set](../README.md#an-icon-set): 6 are plain outlines with their names, and no set has a picture of the zone.
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here takes no part when a diagram runs.

- **External entity** (`threat-external-entity`): A person or a system outside the model that the team does not control.
  - Outline: box. Also found in the app by: interactor.
- **Threat model process** (`threat-process`): Code that handles data, in a data flow diagram.
  - Outline: ellipse. Label: Process. Also found in the app by: dfd.
- **Asset mark** (`threat-asset`): Marks where something worth protecting is kept or passes.
  - Outline: box. Label: A01.
- **Security control mark** (`threat-control`): Marks where a control guards a shape or a boundary.
  - Outline: box. Label: C01. Also found in the app by: countermeasure safeguard.
- **Threat actor mark** (`threat-actor`): Marks what an attacker of one kind can reach.
  - Outline: box. Label: TA01. Also found in the app by: attacker adversary.
- **Threat model legend** (`threat-legend`): The key to the marks: one row for each, with what it stands for.
  - Outline: zone, which holds other shapes. Label: Legend.
- **Attack step** (`threat-step`): One concrete thing an attacker does: a leaf of an attack tree.
  - Outline: box. Label: Step. Also found in the app by: leaf.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
