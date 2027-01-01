// How much of a wide window the exercises use. The widths are in st/global.css, this is
// about which of them is used, and the size of the notes that goes with it.

import {readConfig, writeConfig} from "st/config"

const CONFIG_NAME = "defaults:layout"

// "auto" depends on the window, the others can be chosen for any window. The standard one
// draws the fewest notes, which helps slower computers
export const LAYOUT_CHOICES = ["auto", "standard", "wide", "ultrawide"]

const WIDE_WINDOW = 1600
const ULTRAWIDE_WINDOW = 2400

const NOTE_SCALES = { standard: 1, wide: 1.2, ultrawide: 1.25 }

// larger notes don't fit above the keyboard in windows that are lower than this
const MIN_HEIGHT_FOR_LARGE_NOTES = 900

const SMALL_WINDOW = 1000
const SMALL_SCALE = 0.8

// for reading notes
const MIN_COLUMNS = 10

export function loadLayoutChoice() {
  let choice = readConfig(CONFIG_NAME)
  return LAYOUT_CHOICES.includes(choice) ? choice : "auto"
}

export function saveLayoutChoice(choice) {
  writeConfig(CONFIG_NAME, choice)
}

// width, height: of the window in pixels
export function resolveLayout(choice, {width, height}) {
  let mode = choice

  if (!NOTE_SCALES[mode]) {
    mode = width >= ULTRAWIDE_WINDOW ? "ultrawide" : width >= WIDE_WINDOW ? "wide" : "standard"
  }

  let scale = width < SMALL_WINDOW ? SMALL_SCALE :
    height < MIN_HEIGHT_FOR_LARGE_NOTES ? 1 : NOTE_SCALES[mode]

  return { choice, mode, scale }
}

// How many columns of notes are needed to fill a staff while they're moving.
//   width: of the staff in pixels, start: where the first column is
export function noteColumnCount({mode, width, start, noteWidth}) {
  if (mode == "standard") { return MIN_COLUMNS }

  // one more than what's visible, they're moved to the right at first
  return Math.max(MIN_COLUMNS, Math.ceil((width - start) / noteWidth) + 1)
}
