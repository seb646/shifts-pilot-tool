import fs from 'node:fs'
import path from 'node:path'

/** Minimal flag parsing for the library scripts: --name value, --flag, repeated --name. */
export const argv = process.argv.slice(2)
export const flag = (name: string) => argv.includes(`--${name}`)
export const values = (name: string) =>
  argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] && !argv[i + 1]!.startsWith('--') ? [argv[i + 1]!] : []))
export const value = (name: string) => values(name)[0]

/**
 * Where a report goes: --out/--report if given, else the repo's docs/ folder (../docs from
 * web/, mounted at /docs in the web container), else the current folder.
 */
export function reportPath(file: string, flagName = 'out') {
  const given = value(flagName)
  if (given) return given
  const dir = ['../docs', '/docs'].find((d) => fs.existsSync(d))
  return path.resolve(dir ?? '.', file)
}
