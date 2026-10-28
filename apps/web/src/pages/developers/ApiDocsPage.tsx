import { openapiDocument } from "@bottlemap/contracts";
import { SectionHeading } from "@bottlemap/ui";
import SwaggerUI from "swagger-ui-react";
import "swagger-ui-react/swagger-ui.css";

/**
 * Reference docs rendered from the OpenAPI contract. `openapiDocument` is generated from
 * packages/contracts/openapi.yaml at contracts build time, so no YAML parser is needed in the browser.
 */
export default function ApiDocsPage() {
  return (
    <section className="web-section web-section--tight">
      <SectionHeading
        as="h1"
        title="Dokumentacja API"
        description="Referencja wygenerowana z kontraktu OpenAPI 3.1 (packages/contracts/openapi.yaml)."
      />
      <div className="web-swagger">
        <SwaggerUI
          spec={openapiDocument as unknown as object}
          docExpansion="list"
          defaultModelsExpandDepth={0}
        />
      </div>
    </section>
  );
}
