import { fileURLToPath } from 'node:url'
export const cliRoot = fileURLToPath(new URL('../../../tools/obsidian-importer/', import.meta.url))
export { createHash } from 'node:crypto'
export { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync, type Dirent } from 'node:fs'
export { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
export { default as process } from 'node:process'
export { homedir, platform } from 'node:os'
