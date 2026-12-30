// Compares the guide with the app. It reads files, so it only works with npm test
// and isn't part of specs.js

import {existsSync, readdirSync, readFileSync} from "fs"
import {LOCALES, t} from "st/i18n"
import {noteLabel} from "st/note_labels"
import {LEVELS} from "st/levels"
import {RHYTHM_LEVELS, RHYTHM_NOTE_LEVELS} from "st/rhythms"
import {TECHNIQUE_EXERCISES} from "st/technique"
import {KeySignature} from "st/music"
import SongParser from "st/song_parser"

describe("guide", function() {
  let files = readdirSync("static/guides").filter(file => file.endsWith(".md"))
  let pages = files.filter(file => !/\.[a-z]{2}\.md$/.test(file)).map(file => file.replace(/\.md$/, ""))

  let languages = Object.keys(LOCALES)
  let read = (page, language) =>
    readFileSync(`static/guides/${page}${language == "en" ? "" : `.${language}`}.md`, "utf8")

  it("has every page in every language", function() {
    let expected = languages.flatMap(language =>
      pages.map(page => language == "en" ? `${page}.md` : `${page}.${language}.md`)
    )
    expect(files.sort()).toEqual(expected.sort())
  })

  it("lists the levels like the app", function() {
    for (let language of languages) {
      let listed = [...read("generators", language).matchAll(/^\d+\.\s+\*\*([^*]+)\*\*.*— (.*)$/gm)]
        .map(([, name, keys]) => `${name}: ${keys}`)

      let and = { en: "and", de: "und" }[language]
      expect(listed).withContext(language).toEqual(LEVELS.map(level => {
        let keys = level.keys.map(key => noteLabel(KeySignature.forCount(key).name(), language))
        return `${t(`level.${level.exercise}`, {}, language)}: ${keys.join(` ${and} `)}`
      }))
    }
  })

  it("lists the rhythm levels like the app", function() {
    for (let language of languages) {
      let listed = [...read("rhythm", language).matchAll(/^(\d+)\.\s+\*\*([^*]+)\*\* — .+$/gm)]
        .map(([, number, name]) => `${number}. ${name}`)

      let expected = [RHYTHM_LEVELS, RHYTHM_NOTE_LEVELS].flatMap(levels =>
        levels.map((level, idx) => `${idx + 1}. ${t(`rhythm_level.${level.id}`, {}, language)}`)
      )
      expect(listed).withContext(language).toEqual(expected)
    }
  })

  it("lists the technique exercises like the app", function() {
    for (let language of languages) {
      let listed = [...read("posture", language).matchAll(/^(\d+)\.\s+\*\*([^*]+)\*\* — .+$/gm)]
        .map(([, number, name]) => `${number}. ${name}`)

      let expected = TECHNIQUE_EXERCISES.map((exercise, idx) =>
        `${idx + 1}. ${t(`technique_exercise.${exercise.id}`, {}, language)}`
      )
      expect(listed).withContext(language).toEqual(expected)
    }
  })

  it("has working examples in the LML guide", function() {
    for (let language of languages) {
      let examples = [...read("lml", language).matchAll(/(?:^ {4}.*\n(?:\n+(?= {4}))?)+/gm)]
        .map(([code]) => code.replace(/^ {4}/gm, ""))

      expect(examples.length).toBeGreaterThan(10)

      for (let code of examples) {
        expect(() => SongParser.load(code, {})).withContext(`${language}: ${code}`).not.toThrow()
      }
    }
  })

  it("only references existing local images", function() {
    let imageRefs = 0

    for (let file of files) {
      let text = readFileSync(`static/guides/${file}`, "utf8")
      for (let [, url] of text.matchAll(/!\[[^\]]*\]\((\/static\/[^)]+)\)/g)) {
        imageRefs += 1
        let localPath = url.slice(1)
        expect(existsSync(localPath)).withContext(`${file}: ${url}`).toBe(true)

        if (localPath.endsWith(".svg")) {
          let svg = readFileSync(localPath, "utf8")
          expect(svg).withContext(localPath).toMatch(/^<svg\b[\s\S]*<\/svg>\s*$/)
        } else if (localPath.endsWith(".png")) {
          let header = readFileSync(localPath).subarray(0, 8)
          expect([...header]).withContext(localPath).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        }
      }
    }

    expect(imageRefs).toBeGreaterThanOrEqual(8)
  })
})
