// Compares the texts with the source code. It reads files, so it only works with
// npm test and isn't part of specs.js

import {readdirSync, readFileSync} from "fs"
import {LOCALES} from "st/i18n"

describe("i18n usage", function() {
  let source = readdirSync("static/js/st", { recursive: true })
    .filter(file => /\.jsx?$/.test(file) && !/locales|song_parser_peg/.test(file))
    .map(file => readFileSync(`static/js/st/${file}`, "utf8"))
    .join("\n")

  // t("practice.hits")
  let used = new Set([...source.matchAll(/\bt\("([^"]+)"/g)].map(m => m[1]))

  // t(`staff.${name}`), these are checked in i18n_spec
  let prefixes = [...source.matchAll(/\bt\(`([a-z_.]+\.)\$\{/g)].map(m => m[1])

  it("finds texts in the source", function() {
    expect(used.size).toBeGreaterThan(20)
    expect(prefixes).toContain("staff.")
    expect(prefixes).toContain("flash_cards.question.")
  })

  it("has a text for every key that's used", function() {
    expect([...used].filter(key => !(key in LOCALES.en))).toEqual([])
  })

  it("has no unused texts", function() {
    let unused = Object.keys(LOCALES.en).filter(key =>
      !used.has(key) && !prefixes.some(prefix => key.startsWith(prefix))
    )
    expect(unused).toEqual([])
  })
})
