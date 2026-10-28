/**
 * Generates TypeScript artifacts from openapi.yaml (the source of truth):
 *  - src/openapi.generated.ts  the parsed document (used by the server for validation)
 *  - src/schema.generated.ts   path/operation types (openapi-typescript)
 *  - src/zod.generated.ts      zod schemas for every component schema
 */
import { readFileSync, writeFileSync } from "node:fs";
import { jsonSchemaToZod } from "json-schema-to-zod";
import openapiTS, { astToString } from "openapi-typescript";
import { parse } from "yaml";

type Json = Record<string, unknown>;

const root = new URL("../", import.meta.url);
const specUrl = new URL("openapi.yaml", root);
const doc = parse(readFileSync(specUrl, "utf8")) as Json;
const banner = "// Generated from openapi.yaml by scripts/generate.ts — do not edit.\n/* eslint-disable */\n";

writeFileSync(
  new URL("src/openapi.generated.ts", root),
  `${banner}export const openapiDocument = ${JSON.stringify(doc, null, 2)} as const;\n`,
);

const ast = await openapiTS(specUrl);
writeFileSync(new URL("src/schema.generated.ts", root), banner + astToString(ast));

const schemas = (doc.components as Json).schemas as Record<string, Json>;

/** Inline internal $refs and convert OpenAPI 3.1 constructs json-schema-to-zod does not know. */
function prepare(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(prepare);
  if (!node || typeof node !== "object") return node;
  const obj = node as Json;
  if (typeof obj.$ref === "string") {
    const name = obj.$ref.replace("#/components/schemas/", "");
    return prepare(schemas[name]);
  }
  const out: Json = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === "prefixItems") out.items = prepare(v);
    else if (k === "description" || k === "example" || k === "default") continue;
    else out[k] = prepare(v);
  }
  if (Array.isArray(obj.prefixItems)) out.additionalItems = false;
  return out;
}

const lines = [banner, 'import { z } from "zod";', ""];
for (const [name, schema] of Object.entries(schemas)) {
  const expr = jsonSchemaToZod(prepare(schema) as never, { module: "none" })
    .trim()
    .replace(/;$/, "");
  lines.push(`export const ${name}Schema = ${expr};`);
  lines.push(`export type ${name} = z.infer<typeof ${name}Schema>;`, "");
}
writeFileSync(new URL("src/zod.generated.ts", root), lines.join("\n"));
console.log(`contracts: generated ${Object.keys(schemas).length} schemas`);
