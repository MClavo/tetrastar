const owner = "^((?:frontend/src/features|backend/src/modules)/[^/]+)/";
const privateFile = owner + "(?!index\\.ts$)";
const state = "^frontend/src/features/[^/]+/state/";
const domain = "^(frontend|backend)/src/(domain/|.*/domain/)";
const blueprints = "^packages/blueprints/src/";
const publicBlueprints = blueprints + "index\\.ts$";
const stateLibraries = "(^|/)node_modules/(zustand|immer)/";

export default {
  forbidden: [
    {
      name: "no-runtime-cycles",
      severity: "error",
      comment: "Break the runtime cycle or use a type-only import for types.",
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
    },
    {
      name: "no-unresolved-internal-imports",
      severity: "error",
      comment:
        "Check the file path, workspace package name, or TypeScript alias.",
      from: {},
      to: { couldNotResolve: true, path: "^(\\.{1,2}/|/|@/|@tetrastar/|#)" },
    },
    {
      name: "use-other-module-index",
      severity: "error",
      comment: "Import another feature or module through its root index.ts.",
      from: { path: owner },
      to: { path: privateFile, pathNot: "^$1/" },
    },
    {
      name: "compose-through-public-index",
      severity: "error",
      comment: "Compose features and modules through their root index.ts.",
      from: { path: "^(frontend|backend)/src/", pathNot: owner },
      to: { path: privateFile },
    },
    {
      name: "shared-must-remain-independent",
      severity: "error",
      comment: "Move product-specific work out of shared code.",
      from: { path: "^(frontend|backend)/src/shared/" },
      to: { path: owner + "|" + blueprints },
    },
    {
      name: "app-is-the-composition-root",
      severity: "error",
      comment: "Pass dependencies from app instead of importing app code.",
      from: { path: "^(frontend|backend)/src/(features|modules|shared)/" },
      to: { path: "^(frontend|backend)/src/app/" },
    },
    {
      name: "frontend-cannot-import-backend",
      severity: "error",
      comment: "Use the HTTP API to communicate with the backend.",
      from: { path: "^frontend/src/" },
      to: { path: "^backend/" },
    },
    {
      name: "backend-cannot-import-frontend",
      severity: "error",
      comment: "Serve the compiled UI without importing frontend code.",
      from: { path: "^backend/src/" },
      to: { path: "^frontend/" },
    },
    {
      name: "domain-imports-domain-only",
      severity: "error",
      comment:
        "Keep domain logic independent of frameworks, transport and infrastructure. Move integration code to the edge.",
      from: { path: domain },
      to: { pathNot: domain + "|" + publicBlueprints },
    },
    {
      name: "blueprints-domain-only",
      severity: "error",
      from: { path: blueprints },
      to: { pathNot: blueprints + "|(^|/)node_modules/zod/" },
    },
    {
      name: "consume-blueprints-through-index",
      severity: "error",
      from: { path: "^(frontend|backend)/src/" },
      to: { path: "^packages/blueprints/", pathNot: publicBlueprints },
    },
    {
      name: "application-cannot-import-implementations",
      severity: "error",
      comment: "Wire infrastructure and HTTP implementations in app.",
      from: { path: "^backend/src/modules/[^/]+/application/" },
      to: {
        path: "^backend/src/.*/(infrastructure|routes)/|(^|/)node_modules/(@fastify/|fastify/)|^(node:)?(fs|child_process|http|https|sqlite)(/|$)",
      },
    },
    {
      name: "server-capabilities-stay-in-backend",
      severity: "error",
      comment:
        "Keep filesystem, process and persistent data access on the server.",
      from: { path: "^frontend/src/" },
      to: {
        path: "^(node:)?(fs|child_process|process|sqlite|worker_threads)(/|$)",
      },
    },
    {
      name: "state-libraries-only-in-stores-and-hooks",
      severity: "error",
      comment: "Use the feature's named actions and selector hooks.",
      from: {
        path: "^frontend/src/",
        pathNot: state + "[^/]+\\.(store|hooks)\\.ts$",
      },
      to: { path: stateLibraries },
    },
    {
      name: "private-store-only-for-actions-and-hooks",
      severity: "error",
      comment:
        "Keep the store private. Export hooks and actions from state/index.ts.",
      from: {
        path: "^frontend/src/",
        pathNot: state + "[^/]+\\.(actions|hooks)\\.ts$",
      },
      to: { path: "\\.store\\.ts$" },
    },
    {
      name: "consume-state-through-index",
      severity: "error",
      comment: "Import named actions and hooks from state/index.ts.",
      from: { path: "^frontend/src/", pathNot: state },
      to: { path: state + "(?!index\\.ts$)" },
    },
  ],
  options: {
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["types", "development", "import", "default"],
    },
    tsConfig: { fileName: "frontend/tsconfig.json" },
    tsPreCompilationDeps: "specify",
    doNotFollow: { path: "(^|/)node_modules/" },
    exclude: {
      path: "^((frontend|backend)/)?(dist|coverage|playwright-report|test-results)/",
    },
  },
};
