import { expect, test } from "@playwright/test";

import { operationLines, schemaText, typeLines } from "../../../.claude/checks/introspect.mts";

const DOCUMENT = {
  paths: {
    "/api/products/{productId}/prices": {
      put: {
        operationId: "UpdateProductPrices",
        summary: "Update the  prices\nof a product",
        parameters: [{ name: "productId", in: "path", required: true }],
        requestBody: {
          content: {
            "application/json": { schema: { allOf: [{ $ref: "#/components/schemas/ProductPrice" }] } },
            "text/json": { schema: { $ref: "#/components/schemas/Other" } },
          },
        },
        responses: { "204": {}, "401": {} },
      },
      get: { operationId: "GetProductPrices", responses: { "200": {} } },
    },
    "/api/stocks": {
      post: {
        operationId: "SaveStocks",
        requestBody: { content: { "application/*+json": { schema: { type: "array", items: { $ref: "#/x/Stock" } } } } },
        responses: { "200": {} },
      },
    },
  },
  components: {
    schemas: {
      ProductPrice: {
        required: ["productId"],
        properties: {
          productId: { type: "string" },
          prices: { type: "array", items: { $ref: "#/components/schemas/Price" } },
          minQuantity: { type: "integer", format: "int32" },
          kind: { oneOf: [{ $ref: "#/components/schemas/PriceKind" }, { type: "string" }] },
        },
      },
      PriceKind: { type: "string", enum: ["List", "Sale"] },
      Empty: { type: "object" },
    },
  },
};

test.describe("introspect REST lines", () => {
  test("each operation line ends with the type of its JSON request body", () => {
    expect(operationLines(DOCUMENT)).toEqual([
      "PUT /api/products/{productId}/prices | UpdateProductPrices | Update the prices of a product | productId(path,required) | 204,401 | ProductPrice",
      "GET /api/products/{productId}/prices | GetProductPrices |  |  | 200 | ",
      "POST /api/stocks | SaveStocks |  |  | 200 | Stock[]",
    ]);
  });

  test("each type line lists the fields a body accepts, the required ones marked, or the values of an enumeration", () => {
    expect(typeLines(DOCUMENT)).toEqual([
      "type ProductPrice | productId:string,required prices:Price[] minQuantity:integer(int32) kind:PriceKind|string",
      "type PriceKind | enum List,Sale",
      "type Empty | ",
    ]);
  });

  test("a document without schemas has no type lines", () => {
    expect(typeLines({ paths: {} })).toEqual([]);
  });
});

test.describe("introspect GraphQL schema", () => {
  test("says the schema is empty, and where to look, when the endpoint answers no types", async () => {
    const empty = {
      data: {
        __schema: {
          queryType: { name: "Query" },
          mutationType: null,
          subscriptionType: null,
          types: [],
          directives: [],
        },
      },
    };

    await expect(schemaText(empty)).rejects.toThrow(
      "introspect: /graphql answered an empty schema (no types, though it names the query type Query)",
    );
  });

  test("names a schema without a list of types as one that cannot be built, not as an empty one", async () => {
    const truncated = { data: { __schema: { queryType: { name: "Query" } } } };

    await expect(schemaText(truncated)).rejects.toThrow(
      "introspect: /graphql answered a schema without a list of types that cannot be built",
    );
  });
});
