import tsPlugin from "@typescript-eslint/eslint-plugin"
import tsParser from "@typescript-eslint/parser"
import skipFormatting from "@vue/eslint-config-prettier/skip-formatting"
import { defineConfigWithVueTs, vueTsConfigs } from "@vue/eslint-config-typescript"
import pluginVue from "eslint-plugin-vue"
import { defineConfig, globalIgnores } from "eslint/config"

const vueConfig = defineConfigWithVueTs(
	{
		files: ["packages/frontend/**/*.{ts,mts,tsx,vue}"],
		name: "Files to lint Vue",
	},
	pluginVue.configs["flat/essential"],
	vueTsConfigs.recommendedTypeChecked,
	{
		languageOptions: {
			parserOptions: {
				projectService: true,
			},
		},
	},
	skipFormatting,
)

export default defineConfig([
	globalIgnores([
		'node_modules',
		'**/dist',
		'**/pnpm*',
		'**/.pnpm*',
		'**/*.md',
		'**/*.config.{js,ts,mjs,cjs,json}'
	]),
	...vueConfig,
	{
		files: ["packages/backend/**/*.ts"],
		languageOptions: {
			parser: tsParser,
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
		plugins: {
			"@typescript-eslint": tsPlugin,
		},
		settings: {
			"import/resolver": {
				typescript: {
					alwaysTryTypes: true,
					project: "./tsconfig.base.json",
				},
			},
		},
		rules: {
			"max-len": ["error", { code: 120, ignoreRegExpLiterals: true, ignoreTemplateLiterals: true }],
			"no-unused-vars": "off",
			"@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
			"arrow-body-style": ["error", "as-needed"],
			camelcase: "error",
			curly: ["error", "multi-line"],
			eqeqeq: ["error", "always"],
			"no-console": "off",
			"no-var": "error",
			"prefer-const": "error",
			yoda: "error",
		},
	},
	{
		files: [
			"README.md",
			"pnpm*",
			".pnpm*",
			"**/*.config.{js,ts,mjs,cjs,json}",
			"**/.config.*",
			"**/.eslintrc",
			"**/.prettierrc",
			"**/*.rc.{js,json,yml,yaml}",
		],
		rules: {
			"prettier/prettier": "off",
		},
	},
	{
		files: [
			"packages/frontend/**/*.vue",
		],
		rules: {
			"vue/multi-word-component-names": "off",
		}
	}
])
