// Language of the interface. The texts are in st/locales, names of notes, keys and
// chords are in st/note_labels.
//
// The language is chosen when the page loads and stays the same until then, so
// it's fine to use t() anywhere

import en from "st/locales/en"
import de from "st/locales/de"
import {readConfig, writeConfig} from "st/config"

export const LOCALES = {en, de}

export const LANGUAGES = [
  { value: "de", name: "Deutsch" },
  { value: "en", name: "English" },
]

const CONFIG_NAME = "language"

// saved: what the user has chosen, if anything
// preferred: languages of the browser like "de-AT", most important first
export function pickLanguage(saved, preferred=[]) {
  let supported = Object.keys(LOCALES)
  let candidates = [saved, ...preferred.map(tag => tag.toLowerCase().split("-")[0])]
  return candidates.find(language => supported.includes(language)) || "en"
}

const currentLanguage = typeof window == "undefined" ?
  "en" : pickLanguage(readConfig(CONFIG_NAME), navigator.languages)

if (typeof document != "undefined" && document.documentElement) {
  document.documentElement.lang = currentLanguage
}

export function getLanguage() {
  return currentLanguage
}

export function setLanguage(language) {
  writeConfig(CONFIG_NAME, language)
  window.location.reload()
}

// "Level {number}" with {number: 3} -> "Level 3"
export function t(key, params={}, language=currentLanguage) {
  let text = LOCALES[language][key]

  if (text == null) {
    console.error(`missing text for ${language}: ${key}`)
    return key
  }

  return text.replace(/\{(\w+)\}/g, (_, name) => params[name])
}
