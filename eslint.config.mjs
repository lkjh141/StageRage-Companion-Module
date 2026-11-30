import { generateEslintConfig } from '@companion-module/tools/eslint/config.mjs'

const base = await generateEslintConfig({})

export default [
	{ ignores: ['node_modules/', 'pkg/', '.yarn/', '*.tgz'] },
	...base,
	{
		files: ['src/**/*.js', 'test/**/*.js'],
		languageOptions: { sourceType: 'module' },
	},
]
