import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import hooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

const frontend = "frontend/src/**/*.{ts,tsx,mts,cts}";
const featureState = "frontend/src/features/*/state";
const useStateApi = "Use the feature's named actions and selector hooks.";
const noStateForwarding = {
  selector: "ExportAllDeclaration, ExportNamedDeclaration[source]",
  message:
    "Export locally defined actions or hooks. Keep re-exports in state/index.ts.",
};
const httpMessage = "Move HTTP access into an API module or shared transport.";

export default defineConfig(
  globalIgnores([
    "**/dist/",
    "**/coverage/",
    "playwright-report/",
    "test-results/",
  ]),
  { linterOptions: { noInlineConfig: true } },
  js.configs.recommended,
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-check": false,
          "ts-expect-error": true,
          "ts-ignore": true,
          "ts-nocheck": true,
        },
      ],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-floating-promises": [
        "error",
        { ignoreVoid: false, checkThenables: true },
      ],
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-unsafe-type-assertion": "error",
      "@typescript-eslint/no-unused-vars": ["error", { args: "all" }],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },
  {
    files: [frontend],
    languageOptions: { globals: { window: "readonly", self: "readonly" } },
    extends: [hooks.configs.flat.recommended],
  },
  {
    files: [frontend],
    ignores: [featureState + "/*.store.ts", featureState + "/*.hooks.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["zustand", "zustand/*", "immer", "immer/*"],
              message: useStateApi,
            },
          ],
        },
      ],
    },
  },
  {
    files: [featureState + "/*.store.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "zustand",
              message:
                "Create a vanilla store with createStore from zustand/vanilla.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [featureState + "/*.actions.ts"],
    rules: { "no-restricted-syntax": ["error", noStateForwarding] },
  },
  {
    files: [featureState + "/*.hooks.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "zustand",
              allowImportNames: ["useStore"],
              message: "Subscribe with useStore and a selector.",
            },
          ],
          patterns: [
            {
              group: ["zustand/*", "immer", "immer/*"],
              message: "Keep store construction in *.store.ts.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        noStateForwarding,
        {
          selector:
            "CallExpression[callee.name='useStore'][arguments.length<2]",
          message:
            "Pass a selector to useStore to subscribe to the required slice.",
        },
      ],
    },
  },
  {
    files: [frontend],
    ignores: [featureState + "/*.actions.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          property: "setState",
          message: "Mutate state only in named *.actions.ts functions.",
        },
        { property: "getState", message: useStateApi },
      ],
    },
  },
  {
    files: [
      "frontend/src/features/*/index.ts",
      featureState + "/index.ts",
      "backend/src/modules/*/index.ts",
      "packages/blueprints/src/index.ts",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "ExportAllDeclaration",
          message:
            "List public exports explicitly so private implementation stays private.",
        },
      ],
    },
  },
  {
    files: [
      frontend,
      "backend/src/**/domain/**/*.{ts,tsx}",
      "packages/blueprints/src/**/*.ts",
      "backend/src/modules/*/application/**/*.ts",
    ],
    ignores: [
      "frontend/src/app/api/**/*.ts",
      "frontend/src/features/*/api/**/*.ts",
      "frontend/src/shared/api/**/*.ts",
    ],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          checkGlobalObject: true,
          globals: ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"].map(
            (name) => ({ name, message: httpMessage }),
          ),
        },
      ],
    },
  },
);
