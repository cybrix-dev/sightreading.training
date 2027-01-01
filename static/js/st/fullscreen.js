// Shows the entire app in fullscreen, it stays that way when the page changes.
//
// The names with the prefix are for older versions of Safari

import NoSleep from "nosleep.js"

import {isMobile} from "st/browser"

const CHANGE_EVENTS = ["fullscreenchange", "webkitfullscreenchange"]

let nosleep

export function isFullscreenSupported() {
  return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled)
}

export function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement)
}

// phones are turned to the side and stay on, there's nothing to touch while playing
function keepAwake(isAwake) {
  if (!isMobile()) { return }

  if (isAwake) {
    nosleep ||= new NoSleep()
    nosleep.enable()
    // not every browser can do this, it's fine without it
    window.screen.orientation?.lock?.("landscape")?.catch(() => {})
  } else {
    nosleep?.disable()
  }
}

export async function toggleFullscreen() {
  let isActive = isFullscreen()
  let el = document.documentElement

  try {
    if (isActive) {
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document)
    } else {
      await (el.requestFullscreen || el.webkitRequestFullscreen).call(el)
    }
  } catch (error) {
    console.warn("failed to change fullscreen", error)
  }
}

// calls fn whenever it's turned on or off, returns a function for stopping that
export function listenToFullscreen(fn) {
  let onChange = () => {
    keepAwake(isFullscreen())
    fn(isFullscreen())
  }

  for (let name of CHANGE_EVENTS) { document.addEventListener(name, onChange) }

  return () => {
    for (let name of CHANGE_EVENTS) { document.removeEventListener(name, onChange) }
  }
}
