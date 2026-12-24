import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/ban-ts-comment": "warn",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "no-unused-vars": "off", // handled by @typescript-eslint/no-unused-vars
      "no-empty": ["error", { allowEmptyCatch: true }],
      "@typescript-eslint/no-unused-expressions": ["warn", { allowShortCircuit: true }],
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx}", "src/hooks/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "../pages",
                "../pages/*",
                "../../pages",
                "../../pages/*",
                "**/pages",
                "**/pages/*",
              ],
              message:
                "components y hooks no pueden importar pages; extraé la lógica compartida a components, hooks o utils.",
            },
          ],
        },
      ],
    },
  },
  {
    ignores: [
      "dist/",
      "node_modules/",
      "*.config.js",
    ],
  },
);
