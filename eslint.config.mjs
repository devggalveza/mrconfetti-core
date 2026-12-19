import js from '@eslint/js'
import ts from 'typescript-eslint'

const noComments = {
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          context.report({ loc: comment.loc, message: 'Use descriptive names instead of comments.' })
        }
      },
    }
  },
}

export default ts.config(
  { ignores: ['**/.next/**', '**/dist/**', '**/.output/**', '**/.nitro/**', '**/coverage/**', '**/node_modules/**', '**/*.gen.ts', '**/next-env.d.ts', '**/playwright-report/**', '**/test-results/**'] },
  {
    files: ['{apps,packages}/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...ts.configs.recommended],
    rules: { 'no-debugger': 'error' },
  },
  {
    files: ['apps/{manager,tests}/**/*.{ts,tsx,mjs}'],
    plugins: { project: { rules: { 'no-comments': noComments } } },
    rules: { 'project/no-comments': 'error' },
  },
)
