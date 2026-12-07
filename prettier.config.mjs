import { createRequire } from 'node:module'

const desdeFrontend = createRequire(new URL('./frontend/package.json', import.meta.url))

export default {
  plugins: [desdeFrontend.resolve('prettier-plugin-java'), desdeFrontend.resolve('@prettier/plugin-xml')],
  printWidth: 110,
  singleQuote: true,
  semi: false,
  endOfLine: 'lf',
  overrides: [
    { files: '*.java', options: { tabWidth: 4 } },
    { files: '*.xml', options: { tabWidth: 4, xmlWhitespaceSensitivity: 'ignore' } },
  ],
}
