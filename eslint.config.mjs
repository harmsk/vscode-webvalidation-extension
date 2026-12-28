import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import stylistic from '@stylistic/eslint-plugin';

export default tseslint.config(
	{ ignores: ['out/**', 'node_modules/**', '.vscode-test/**'] },
	js.configs.recommended,
	...tseslint.configs.recommended,
	{
		files: ['src/**/*.ts'],
		plugins: { '@stylistic': stylistic },
		rules: {
			'@stylistic/no-trailing-spaces': 'error',
			'@stylistic/indent': ['error', 'tab', { SwitchCase: 1 }],
			'@stylistic/linebreak-style': ['error', 'unix'],
			'@stylistic/quotes': ['error', 'single'],
			'@stylistic/semi': ['error', 'always'],
			'@stylistic/object-curly-spacing': ['error', 'always'],
			'@stylistic/space-before-blocks': ['error', 'always'],
			'@stylistic/eol-last': 'error'
		}
	}
);
