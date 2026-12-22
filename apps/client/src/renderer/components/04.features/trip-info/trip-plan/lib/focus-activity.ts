// Follow layout changes only during the arrival highlight. Never pull the user
// back to the card once they start interacting with the page.
export function focusActivity(card: HTMLElement) {
  const events = new AbortController()
  const options = { signal: events.signal, passive: true, capture: true }
  let frame = 0
  let lastTop: number | undefined

  function align() {
    frame = 0
    const top = card.getBoundingClientRect().top

    if (lastTop !== undefined && Math.abs(top - lastTop) < 1)
      return

    card.scrollIntoView({ behavior: 'instant', block: 'start' })
    lastTop = card.getBoundingClientRect().top
  }

  const observer = new ResizeObserver(() => {
    if (!frame)
      frame = requestAnimationFrame(align)
  })

  function stopTracking() {
    events.abort()
    observer.disconnect()
    cancelAnimationFrame(frame)
  }

  const timer = setTimeout(clear, 1800)

  function clear() {
    stopTracking()
    clearTimeout(timer)
    card.classList.remove('highlight-pulse')
  }

  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
    window.addEventListener(event, stopTracking, options)

  // The list grows when sections above the selected activity finish loading.
  observer.observe(card.parentElement ?? card)
  const day = card.closest('.trip-info-day-view')

  if (day)
    observer.observe(day)

  align()
  card.classList.add('highlight-pulse')

  return clear
}
