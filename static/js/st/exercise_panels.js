// Which parts of the pages for practicing are open. It's the same for all of them, see
// st/components/exercise_layout

import {readConfig, writeConfig} from "st/config"
import {PLAY_ALONG_CONFIG_NAME} from "st/play_along_tracks"

export const EXERCISE_PANELS_CONFIG_NAME = "defaults:exercise_panels"

// there'd be no room left for the exercise in smaller windows
const MIN_WIDTH_FOR_SETTINGS = 900

function readPanels() {
  let saved = readConfig(EXERCISE_PANELS_CONFIG_NAME)
  if (saved) { return saved }

  // only play-along remembered the keyboard before. It has to be kept right away, it's
  // gone from there the next time something is changed
  let keyboardOpen = readConfig(PLAY_ALONG_CONFIG_NAME)?.keyboardOpen
  if (typeof keyboardOpen != "boolean") { return {} }

  writeConfig(EXERCISE_PANELS_CONFIG_NAME, { keyboardOpen })
  return { keyboardOpen }
}

// width: of the window in pixels
export function loadExercisePanels(width) {
  let {settingsOpen, keyboardOpen} = readPanels()

  return {
    settingsOpen: width >= MIN_WIDTH_FOR_SETTINGS && settingsOpen !== false,
    keyboardOpen: keyboardOpen !== false,
  }
}

export function saveKeyboardOpen(keyboardOpen) {
  writeConfig(EXERCISE_PANELS_CONFIG_NAME, {...readPanels(), keyboardOpen})
}

// small windows always start without the settings, closing them there doesn't mean anything
// for the large ones
export function saveSettingsOpen(settingsOpen, width) {
  if (width < MIN_WIDTH_FOR_SETTINGS) { return }
  writeConfig(EXERCISE_PANELS_CONFIG_NAME, {...readPanels(), settingsOpen})
}
