import js from "@eslint/js";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "benchmark/.builds",
      "benchmark/runs/*/scratch",
      "coverage",
      "playwright-report",
      "test-results",
      "visual-report",
      "visual-results",
      "demo-report",
      "demo-results",
      "demo-public",
      "src/api/schema.d.ts",
      // Stryker's sandbox copies and its report
      ".stryker-tmp",
      "reports",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["scripts/**/*.mjs", "benchmark/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
  {
    // Playwright fixtures call use(), which isn't React's use() hook.
    files: ["e2e/**/*.ts"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    // Agents' reports are kept exactly as they filed them, as the record of a run.
    files: ["benchmark/runs/**/*.mjs"],
    rules: { "no-empty": "off", "@typescript-eslint/no-unused-vars": "off" },
  },
);
