import { ref, shallowRef } from 'vue'
import { openExternalUrl } from '~/shared/lib/opener'

function isPlainClick(event: MouseEvent) {
  return !event.defaultPrevented && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
}

function isExternalSite(link: HTMLAnchorElement) {
  return ['https:', 'http:'].includes(link.protocol)
    && link.origin !== window.location.origin
    && !link.username
    && !link.password
}

function requiresNewTab(url: URL) {
  // Gardens by the Bay sends X-Frame-Options: SAMEORIGIN. A refused frame
  // still fires load, so open it directly while the click is active.
  return url.hostname === 'www.gardensbythebay.com.sg'
    || url.hostname === 'gardensbythebay.com.sg'
    || (url.protocol === 'http:' && window.location.protocol === 'https:')
}

export function openTripLink(url: URL) {
  void openExternalUrl(url.href, '_blank', 'noopener,noreferrer')
}

export function useTripLinkPreview() {
  const previewUrl = shallowRef<URL>()
  const previewVisible = ref(false)

  function handleLinkClick(event: MouseEvent) {
    if (!isPlainClick(event))
      return

    const link = event.target instanceof Element ? event.target.closest('a[href]') : null

    if (!(link instanceof HTMLAnchorElement) || link.isContentEditable || link.hasAttribute('download'))
      return

    if (!isExternalSite(link) || link.closest('.maplibregl-ctrl-attrib, .map-credits'))
      return

    event.preventDefault()
    event.stopPropagation()
    const url = new URL(link.href)

    if (requiresNewTab(url)) {
      openTripLink(url)

      return
    }

    previewUrl.value = url
    previewVisible.value = true
  }

  return { previewUrl, previewVisible, handleLinkClick }
}
