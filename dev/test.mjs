// Runs the frontend specs in Node, no browser or backend required.
//
//   npm test

import {readdirSync} from "fs"
import {join, dirname} from "path"
import {fileURLToPath, pathToFileURL} from "url"

import * as esbuild from "esbuild"
import jasmineCore from "jasmine-core"
import {buildAssets} from "./build_assets.mjs"

// these render to the page, open static/specs.html in a full build to run them
const BROWSER_ONLY = ["staff_two_spec.js"]

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
process.chdir(ROOT)

buildAssets()

const specs = readdirSync("static/js/spec")
  .filter(f => f.endsWith("_spec.js") && !BROWSER_ONLY.includes(f))
  .sort()

const outfile = join(ROOT, "dev/out/specs.cjs")

await esbuild.build({
  stdin: {
    contents: specs.map(f => `import "spec/${f}"`).join("\n"),
    resolveDir: ROOT,
  },
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile,
  sourcemap: "inline",
  nodePaths: ["static/js"],
  loader: {".css": "empty"},
  define: {ST_FRONTEND_ONLY: "true"},
  logLevel: "warning",
})

process.setSourceMapsEnabled(true)

// adds describe, it, expect, etc. to the global scope
const env = jasmineCore.boot().getEnv()
env.configure({random: false})

let passed = 0
const failed = []

env.addReporter({
  specDone(result) {
    if (result.status == "passed") {
      passed += 1
    } else if (result.status == "failed") {
      failed.push(result)
    }
  },
})

await import(pathToFileURL(outfile))
const {overallStatus, incompleteReason} = await env.execute()

for (const {fullName, failedExpectations} of failed) {
  console.log(`\nFAILED: ${fullName}`)
  for (const {message, stack} of failedExpectations) {
    console.log(`  ${message}`)
    const line = stack?.split("\n").find(l => l.includes("_spec.js"))
    if (line) {
      console.log(`  ${line.trim()}`)
    }
  }
}

console.log(`\n${passed} passed, ${failed.length} failed (not run, needs a browser: ${BROWSER_ONLY.join(", ")})`)

if (incompleteReason) {
  console.log(incompleteReason)
}

process.exit(overallStatus == "passed" ? 0 : 1)
