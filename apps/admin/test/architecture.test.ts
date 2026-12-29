import { readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path/posix'
import { Glob } from 'bun'
import { expect, it } from 'bun:test'
import { preProcessFile } from 'typescript'
import { parse } from 'vue/compiler-sfc'

const sliced = new Set(['03.domain', '04.features', '05.modules'])

function rank(layer: string) {
  if (layer === '01.shared')
    return -1
  if (layer === 'app.vue' || layer === 'main.ts' || layer === 'main')
    return Infinity
  return Number.parseInt(layer, 10)
}

function allowed(file: string, specifier: string) {
  if (!specifier.startsWith('~/') && !specifier.startsWith('.'))
    return true

  const path = specifier.split('?')[0]
  const target = path.startsWith('~/') ? normalize(path.slice(2)) : join(dirname(file), path)
  const [from, owner] = file.split('/')
  const [to, slice, ...rest] = target.split('/')

  if (from === to)
    return !(sliced.has(from) || from === '07.views') || owner === slice
  if (rank(from) < rank(to) || (from === '02.kit' && to !== '01.shared'))
    return false
  if (to === '02.kit')
    return !slice || (rest.length === 0 && (slice === 'index' || slice === 'index.ts'))
  if (sliced.has(to))
    return Boolean(slice) && rest.length <= 1
  return true
}

function scriptImports(source: string) {
  return preProcessFile(source).importedFiles.map(item => item.fileName)
}

function imports(file: string, source: string) {
  if (!file.endsWith('.vue'))
    return scriptImports(source)
  const { descriptor, errors } = parse(source, { filename: file })
  expect(errors).toEqual([])
  return [descriptor.script, descriptor.scriptSetup].flatMap(block =>
    block?.src ? [block.src] : scriptImports(block?.content ?? ''),
  )
}

it('allows public entries and rejects upward, sibling and private imports', () => {
  const view = '07.views/overview.vue'
  expect(allowed(view, '~/05.modules/overview')).toBe(true)
  expect(allowed(view, '../05.modules/overview/trend.vue')).toBe(true)
  expect(allowed(view, '~/05.modules/overview/ui/chart.vue')).toBe(false)
  expect(allowed(view, '~/02.kit/tiles.vue')).toBe(false)
  expect(allowed('04.features/auth/login.vue', '../journal/filter')).toBe(false)
  expect(allowed('01.shared/lib/date.ts', '../../00.infrastructure/storage')).toBe(false)
  expect(allowed('03.domain/reports/index.ts', '~/07.views/overview.vue')).toBe(false)
})

it('reads both scripts, type imports, re-exports and lazy imports', () => {
  const source = `
    <script lang="ts">export { foo } from './public'</script>
    <script setup lang="ts">
      import type { Actor } from '~/03.domain/telemetry'
      const load = () => import('~/00.plugins/chart')
    </script>
  `
  expect(imports('demo.vue', source)).toEqual(['./public', '~/03.domain/telemetry', '~/00.plugins/chart'])
})

it('keeps admin layers and slices isolated', () => {
  const cwd = join(import.meta.dir, '../src')
  const violations: string[] = []
  for (const name of new Glob('**/*.{vue,ts}').scanSync({ cwd })) {
    const file = name.replaceAll('\\', '/')
    if (file.startsWith('node_modules/'))
      continue
    for (const specifier of imports(file, readFileSync(join(cwd, file), 'utf8'))) {
      if (!allowed(file, specifier))
        violations.push(`${file} → ${specifier}`)
    }
  }
  expect(violations).toEqual([])
})
