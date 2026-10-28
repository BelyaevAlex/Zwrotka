import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { openapiDocument } from "./openapi.generated";

type Json = Record<string, unknown>;
const addFormats = addFormatsModule as unknown as (ajv: Ajv2020) => Ajv2020;

/** Rewrites document-local refs so the whole document can be registered once under an $id. */
function rebase(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(rebase);
  if (!node || typeof node !== "object") return node;
  return Object.fromEntries(
    Object.entries(node as Json).map(([k, v]) => [
      k,
      k === "$ref" && typeof v === "string" && v.startsWith("#/") ? `openapi${v}` : rebase(v),
    ]),
  );
}

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: "openapi", components: rebase((openapiDocument as Json).components) as Json });

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

/**
 * Validates a response body against the contract. Throws with a readable message on drift.
 * Used by API contract tests (spec: public-api "Contract drift").
 */
export function assertMatchesContract(path: string, method: HttpMethod, status: number, body: unknown): void {
  const paths = (openapiDocument as Json).paths as Record<string, Json>;
  const op = paths[path]?.[method] as Json | undefined;
  if (!op) throw new Error(`Contract: no operation ${method.toUpperCase()} ${path}`);
  const responses = op.responses as Record<string, Json>;
  let response = responses[String(status)];
  if (!response)
    throw new Error(`Contract: ${method.toUpperCase()} ${path} does not declare status ${status}`);
  if (typeof response.$ref === "string") {
    const name = response.$ref.replace("#/components/responses/", "");
    response = ((openapiDocument as Json).components as Json as { responses: Record<string, Json> })
      .responses[name]!;
  }
  const content = response.content as Record<string, { schema: Json }> | undefined;
  const schema = content?.["application/json"]?.schema ?? content?.["application/problem+json"]?.schema;
  if (!schema) {
    if (body !== undefined && body !== null && body !== "") {
      throw new Error(`Contract: ${method.toUpperCase()} ${path} ${status} declares no body`);
    }
    return;
  }
  const validate = ajv.compile(rebase(schema) as Json);
  if (!validate(body)) {
    throw new Error(
      `Contract drift in ${method.toUpperCase()} ${path} ${status}: ${ajv.errorsText(validate.errors, { separator: "; " })}`,
    );
  }
}

/** Looks up a component schema, e.g. for request validation in Fastify. */
export function componentSchema(name: string): Json {
  return { $ref: `openapi#/components/schemas/${name}` };
}
