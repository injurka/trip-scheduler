import { expect, it } from 'bun:test'
import { effectScope, ref } from 'vue'
import { useCursorPages } from '../src/03.domain/reports/use-cursor-pages'
import { useJournal } from '../src/04.features/journal/use-journal'

it('resumes an independent cursor stack, including its initial permalink', () => {
  const history = useCursorPages()
  history.reset(220)
  history.next(130)
  history.next(42)
  const snapshot = history.snapshot()
  history.previous()
  history.reset()
  history.resume(snapshot)
  expect(history.cursor.value).toBe(42)
  expect(history.page.value).toBe(3)
  history.previous()
  history.previous()
  expect(history.cursor.value).toBe(220)
  expect(history.fromLink.value).toBeTrue()
  expect(snapshot.cursors).toEqual([130, 42])
})

it('only discards the absolute event window on a new period, not on pagination', () => {
  const scope = effectScope()
  const days = ref<7 | 30>(7)
  const journal = scope.run(() => useJournal(() => days.value))!
  const window = { from: '2026-03-01T10:00:00Z', to: '2026-03-01T10:05:00Z' }
  journal.select({ platform: 'web', window, errors: true }, 400)
  journal.next(200)
  const snapshot = journal.snapshot()
  journal.firstPage()
  expect(journal.query.value.window).toEqual(window)
  journal.resume(snapshot)
  expect(journal.query.value.before).toBe(200)
  days.value = 30
  expect(journal.query.value).toMatchObject({ days: 30, platform: 'web', errors: true })
  expect(journal.query.value.window).toBeUndefined()
  expect(journal.query.value.before).toBeUndefined()
  scope.stop()
})
