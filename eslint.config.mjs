// @ts-check
import eslint from '@eslint/js';
import angular from 'angular-eslint';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  {
    files: ['**/*.ts'],
    extends: [eslint.configs.recommended, tseslint.configs.strict, tseslint.configs.stylistic, angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': ['error', { type: 'attribute', prefix: 'shop', style: 'camelCase' }],
      '@angular-eslint/component-selector': ['error', { type: 'element', prefix: 'shop', style: 'kebab-case' }],
      '@angular-eslint/prefer-on-push-component-change-detection': 'error',
      // a page that is only its template is a class with nothing in it
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      // What comes from the API is shown as text, never as markup.
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Show text with a binding: nothing from the API may become markup.' },
        { property: 'outerHTML', message: 'Show text with a binding: nothing from the API may become markup.' },
        { property: 'insertAdjacentHTML', message: 'Show text with a binding: nothing from the API may become markup.' },
        { property: 'bypassSecurityTrustHtml', message: 'Show text with a binding: nothing from the API may become markup.' },
      ],
      // The page's Content-Security-Policy allows no inline style: styles are the plain files src/styles.css imports.
      'no-restricted-syntax': [
        'error',
        {
          selector: "Decorator[expression.callee.name='Component'] Property[key.name=/^(styles|styleUrl|styleUrls)$/]",
          message:
            "A component has no styles of its own: the page's Content-Security-Policy forbids inline styles. Add the rules to a file that src/styles.css imports.",
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {
      // the same policy forbids a style written into a tag
      '@angular-eslint/template/no-inline-styles': 'error',
      // and a template shows text as text too
      'no-restricted-syntax': [
        'error',
        {
          selector: 'BoundAttribute[name=/^(innerHTML|outerHTML|srcdoc)$/]',
          message: 'Show text with {{ }}: nothing from the API may become markup.',
        },
      ],
    },
  },
  {
    files: ['tools/**/*.mjs', 'eslint.config.mjs'],
    extends: [eslint.configs.recommended],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
    },
  },
  {
    // the walk also holds the functions it runs inside the page
    files: ['tools/walk.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
]);
