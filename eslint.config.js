import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      'no-restricted-properties': [
        'error',
        {
          property: 'innerHTML',
          message:
            'Direct assignment to innerHTML is forbidden for security. Use DOM nodes and textContent.',
        },
        {
          property: 'outerHTML',
          message:
            'Direct assignment to outerHTML is forbidden for security. Use DOM nodes and textContent.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.property.name="insertAdjacentHTML"]',
          message: 'insertAdjacentHTML is forbidden for security. Use DOM nodes and textContent.',
        },
        {
          selector: 'CallExpression[callee.property.name="write"][callee.object.name="document"]',
          message: 'document.write is forbidden for security.',
        },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@google/genai',
              message:
                'Google GenAI SDK is for dev-time corpus generation only and must never be imported in src/.',
            },
          ],
        },
      ],
    },
  },
  {
    // Classic browser script served as-is from public/ (runs before the module bundle)
    files: ['public/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { window: 'readonly', document: 'readonly' },
    },
  },
  {
    ignores: ['dist/**', 'node_modules/**', '.firebase/**', 'coverage/**'],
  },
);
