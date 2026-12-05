import type { ProjectModule } from "./contract.js";

export const project: ProjectModule = {
  kind: "project",
  id: "idea-garden",
  routes: [
    {
      method: "GET",
      path: "/status",
      handler: ({ capabilities }) => {
        const greeting = capabilities.greeting as {
          greet: () => { message: string; generatedAt: string };
        };
        return Response.json({
          project: "idea-garden",
          status: "ready",
          greeting: greeting.greet()
        });
      }
    }
  ]
};
