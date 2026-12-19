/** Ignore late fixes and errors from a stopped or replaced watch, including one-shot reads. */
export class BrowserLocation {
  private id: number | null = null
  private callbacks?: { position: PositionCallback, error: PositionErrorCallback }

  start(position: PositionCallback, error: PositionErrorCallback) {
    this.stop()
    const callbacks = {
      position: (fix: GeolocationPosition) => {
        if (this.callbacks === callbacks)
          position(fix)
      },
      error: (failure: GeolocationPositionError) => {
        if (this.callbacks === callbacks)
          error(failure)
      },
    }
    this.callbacks = callbacks
    const id = navigator.geolocation.watchPosition(callbacks.position, callbacks.error, {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 15000,
    })

    if (this.callbacks === callbacks)
      this.id = id
    else
      navigator.geolocation.clearWatch(id)
  }

  requestFix() {
    const callbacks = this.callbacks

    if (callbacks)
      navigator.geolocation.getCurrentPosition(callbacks.position, callbacks.error, { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 })
  }

  stop() {
    this.callbacks = undefined
    const id = this.id
    this.id = null

    if (id !== null)
      navigator.geolocation.clearWatch(id)
  }
}
