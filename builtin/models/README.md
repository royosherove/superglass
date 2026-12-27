# Models

Where model calls go: hosted inference, a gateway in front of it, an endpoint you host yourself and an embedding model.

**When to use it.** When you want to show where model calls go: to a provider, through a gateway or to a model you run yourself. If any model will do, see
Architecture.

**How the shapes go together.** Model calls go through the LLM gateway, where there is one, to LLM inference (AWS Bedrock, OpenRouter and Claude Platform are
three products for it) or to an inference endpoint you run yourself (the SageMaker endpoint and Ollama are two).

- Pack `models`: 9 shapes, all in the category Models (`superglass catalogue --group Models`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Models.
- In the advanced UI: the Library, under Models.
- From a terminal: `superglass catalogue --pack models` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept llm-inference`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"llm-inference"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "models"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- An LLM gateway here usually goes with: Model (`llm-inference`). A model here usually goes with: Gateway in front (`llm-gateway`).
- Packs with shapes of the same category: [Azure services](../azure/README.md), [Cloudflare services](../cloudflare/README.md),
  [Google Cloud services](../gcp/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but LLM gateway has the same outline: rounded box.

- **LLM inference** (`llm-inference`): Hosted model calls, such as AWS Bedrock or OpenRouter.
  - Also found by: completion chat tokens.
- **AWS Bedrock** (`bedrock`): LLM inference on AWS Bedrock.
- **OpenRouter** (`openrouter`): LLM inference through OpenRouter.
- **Claude Platform** (`claude-platform`): LLM inference on the Claude Platform.
- **LLM gateway** (`llm-gateway`): One front door for model calls: routing, keys, quotas and logging.
  - Outline: hexagon. Also found by: proxy router litellm.
- **Inference endpoint** (`inference-endpoint`): A model you host yourself, such as a SageMaker endpoint or a Bedrock custom model.
  - Also found by: self hosted serving.
- **SageMaker endpoint** (`sagemaker-endpoint`): A model served from AWS SageMaker.
  - Also found by: aws.
- **Ollama** (`ollama`): A model served on your own machine by Ollama.
- **Embedding model** (`embedding-model`): Turns text into vectors for search.
  - Label: Embeddings. Also found by: embed.

Claude Platform and the other product names and logos belong to their owners. The picture of Claude Platform is Superglass's own drawing, not the maker's logo
file; it recalls the logo so that you can tell the product. Superglass is not affiliated with the makers or endorsed by them. To use a logo that you have the
right to use: Insert, From a file.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
