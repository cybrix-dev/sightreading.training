// Pre-practice posture checklist items and saved UI state

import {readConfig, writeConfig} from "st/config"

const OPEN_CONFIG = "posture:checklistOpen"

// Ordered checks shown before practicing; texts are in st/locales under posture.check.<id>
export const POSTURE_CHECKS = [
  "seat",
  "arms",
  "wrist",
  "hand",
  "comfort",
]

export function loadChecklistOpen() {
  return readConfig(OPEN_CONFIG, true) !== false
}

export function saveChecklistOpen(open) {
  writeConfig(OPEN_CONFIG, !!open)
}
