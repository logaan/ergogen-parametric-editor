import ts from 'typescript-eslint'

export default [{
  files: ['src/**/*.{ts,tsx}'],
  languageOptions: { parser: ts.parser },
  rules: {
    complexity: process.env.STRICT_COMPLEXITY ? ['error', 12] : ['warn', 7]
  }
}]
