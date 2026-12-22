import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'
// @ts-expect-error path-browserify implements the POSIX path API without declarations
import path from 'path-browserify'

export const { basename, dirname, join, relative, isAbsolute } = path
export function resolve(...parts: string[]): string { return path.resolve('/', ...parts) }
export const process = { env: { OBSIDIAN_IMPORTER_CACHE_DIR: '/cache' }, pid: 1, cwd: () => '/' }
export const platform = () => 'linux'
export const homedir = () => '/home'
export const cliRoot = '/'
export const createHash = () => ({ update: (value: string) => ({ digest: () => bytesToHex(sha256(value)) }) })

// One worker owns one folder. Binary files remain File handles until upload.
const files = new Map<string, File>()
const directories = new Map<string, Set<string>>()
export const cache = new Map<string, string>()
export function mount(entries: { path: string, file: File }[]) {
  const root = entries[0]?.path.split('/')[0]
  if (!root) throw new Error('Папка пуста')
  for (const entry of entries) {
    const parts = entry.path.split('/')
    if (parts.length < 2 || parts[0] !== root || parts.some(p => !p || p === '.' || p === '..' || p.includes('\\')))
      throw new Error('Выберите одну папку путешествия')
    let dir = '/vault'
    for (const name of parts) {
      if (!directories.has(dir)) directories.set(dir, new Set())
      directories.get(dir)!.add(name)
      dir += '/' + name
    }
    files.set(dir, entry.file)
  }
  return '/vault/' + root
}
export function existsSync(p: string) {
  return files.has(p) || directories.has(p) || cache.has(p)
}
export function statSync(p: string) {
  if (!existsSync(p)) throw new Error('Файл недоступен: ' + p)
  const file = files.get(p)
  return { name: basename(p), isDirectory: () => directories.has(p), isFile: () => !!file, size: file?.size, mtimeMs: file?.lastModified }
}
export function readdirSync(p: string, opts?: { withFileTypes?: boolean }) {
  const names = [...(directories.get(p) ?? [])].sort()
  return opts?.withFileTypes ? names.map(name => statSync(join(p, name))) : names
}
declare const FileReaderSync: new () => { readAsText: (file: File) => string }
export function readFileSync(p: string, encoding?: string) {
  if (cache.has(p)) return cache.get(p)!
  const file = files.get(p)
  if (!file) throw new Error('Файл недоступен: ' + p)
  return encoding ? new FileReaderSync().readAsText(file) : file
}
export function mkdirSync() {}
export function writeFileSync(p: string, value: string) { cache.set(p, value) }
export function unlinkSync(p: string) { cache.delete(p) }
export function renameSync(from: string, to: string) {
  cache.set(to, cache.get(from)!)
  cache.delete(from)
}
