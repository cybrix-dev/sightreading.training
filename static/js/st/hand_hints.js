// Which hints about playing are written next to the notes when reading them

import {readConfig, writeConfig} from "st/config"

const CONFIG_NAME = "sight_reading:handHints"

// hands: R or L, fingers: numbers from 1 to 5. Both are shown until they're turned off
export function loadHandHints() {
  let {hands, fingers} = readConfig(CONFIG_NAME) || {}
  return { hands: hands !== false, fingers: fingers !== false }
}

export function saveHandHints({hands, fingers}) {
  writeConfig(CONFIG_NAME, { hands, fingers })
}
