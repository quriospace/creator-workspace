import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type {
  RuntimeJsonSchema,
  RuntimeJsonSchemaProperty,
  RuntimeToolContext,
  RuntimeToolProvider,
} from "../../runtime/contracts.js";

function propertyToZod(property: RuntimeJsonSchemaProperty): z.ZodTypeAny {
  let field: z.ZodTypeAny;

  switch (property.type) {
    case "string":
      field = z.string()
        .min(property.minLength ?? 0)
        .max(property.maxLength ?? Number.MAX_SAFE_INTEGER);
      break;
    case "integer":
      field = z.number().int()
        .min(property.minimum ?? -Number.MAX_SAFE_INTEGER)
        .max(property.maximum ?? Number.MAX_SAFE_INTEGER);
      break;
    case "number":
      field = z.number();
      break;
    case "boolean":
      field = z.boolean();
      break;
    case "object":
      field = property.additionalProperties === false ? z.object(schemaToZodShape(property as RuntimeJsonSchema)) : z.object(schemaToZodShape(property as RuntimeJsonSchema)).passthrough();
      break;
    case "array":
      field = z.array(z.unknown());
      break;
  }

  if (property.enum) field = z.enum(property.enum as [string, ...string[]]);
  return field.describe(property.description ?? property.type);
}

function schemaToZodShape(schema: RuntimeJsonSchema): z.ZodRawShape {
  const shape: z.ZodRawShape = {};
  const required = new Set(schema.required ?? []);

  for (const [name, property] of Object.entries(schema.properties ?? {})) {
    const field = propertyToZod(property);
    shape[name] = required.has(name) ? field : field.optional();
  }

  return shape;
}

export async function registerRuntimeToolProviders(
  server: McpServer,
  providers: RuntimeToolProvider[],
  context: RuntimeToolContext,
): Promise<void> {
  const providerIds = new Set<string>();
  const toolNames = new Set<string>();

  for (const provider of providers) {
    if (providerIds.has(provider.id)) {
      throw new Error("Duplicate runtime tool provider ID: " + provider.id);
    }
    providerIds.add(provider.id);

    for (const tool of provider.tools) {
      if (toolNames.has(tool.name)) throw new Error("Duplicate runtime tool name: " + tool.name);
      toolNames.add(tool.name);

      server.tool(
        tool.name,
        tool.description,
        schemaToZodShape(tool.inputSchema),
        async (args) => {
          try {
            const result = await tool.execute(args as Record<string, unknown>, context);
            if (result && typeof result === "object" && "content" in result) return result as any;
            return {
              content: [{
                type: "text" as const,
                text: typeof result === "string" ? result : JSON.stringify(result) ?? "null",
              }],
            };
          } catch (error) {
            return {
              isError: true,
              content: [{
                type: "text" as const,
                text: error instanceof Error ? error.message : "Tool execution failed.",
              }],
            };
          }
        },
      );
    }
  }
}
