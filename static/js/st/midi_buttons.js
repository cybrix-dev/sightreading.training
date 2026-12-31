// Buttons of midi keyboards that control the exercises, like the ones of a tape recorder.
// Every button is a controller with its own number, it sends 127 when it's pressed and 0
// after that. The numbers depend on the keyboard, they are set up with the midi devices.
//
// Pages have a function for every button they use:
// midiButtons = { play, stop, record, next, metronome, loop }

import {readConfig, writeConfig} from "st/config"

export const MIDI_BUTTONS = ["play", "stop", "record", "next", "metronome", "loop"]

// The higher ones are commands for the device, like turning off all notes
export const MAX_CONTROLLER = 119

const CONFIG_NAME = "defaults:midiButtons"

// the numbers from 102 to 119 don't have another meaning in midi
const DEFAULT_CONTROLLERS = {
  play: 112,
  stop: 111,
  record: 113,
  next: 110,
  metronome: 117,
  loop: 108,
}

const CONTROLLER_MESSAGE = 176

let isController = number => Number.isInteger(number) && number >= 0 && number <= MAX_CONTROLLER

// { controller, value }, null for all other messages
export function parseController({data: [status, controller, value]}) {
  let isValid = (status & 0xf0) == CONTROLLER_MESSAGE && isController(controller)
  return isValid ? { controller, value } : null
}

// controllers: the number for every button, null when it isn't used
// Returns { button, isPressed }, null if the message is from something else
export function parseButton(controllers, message) {
  let parsed = parseController(message)
  let button = parsed && MIDI_BUTTONS.find(button => controllers[button] === parsed.controller)
  return button ? { button, isPressed: parsed.value > 0 } : null
}

// Two buttons can't have the same controller, the other one gets the old number instead
export function assignController(controllers, button, controller) {
  let other = controller != null &&
    MIDI_BUTTONS.find(other => other != button && controllers[other] === controller)

  return {
    ...controllers,
    ...(other && { [other]: controllers[button] }),
    [button]: controller,
  }
}

// for a number that was typed in, nothing turns the button off. It's not changed if the
// number doesn't make sense
export function assignText(controllers, button, text) {
  if (text.trim() == "") {
    return assignController(controllers, button, null)
  }

  return isController(+text) ? assignController(controllers, button, +text) : controllers
}

export function loadMidiButtons() {
  let saved = readConfig(CONFIG_NAME)
  let controllers = {}

  for (let button of MIDI_BUTTONS) {
    let controller = saved?.[button]
    if (controller === null || isController(controller)) {
      controllers[button] = controller
    }
  }

  // the number of a button that hasn't been set up yet could be used for another one already
  for (let button of MIDI_BUTTONS.filter(button => !(button in controllers))) {
    let controller = DEFAULT_CONTROLLERS[button]
    controllers[button] = Object.values(controllers).includes(controller) ? null : controller
  }

  return controllers
}

export function saveMidiButtons(controllers) {
  writeConfig(CONFIG_NAME, controllers)
}
