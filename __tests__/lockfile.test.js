/**
 * Every package in package-lock.json must come from the public npm registry.
 *
 * npm writes each package's download URL into the lockfile as `resolved`. An
 * install on a machine whose user .npmrc points at a private registry writes
 * that registry's URL instead. This repo is public, so the URL leaks a private
 * hostname, and CI cannot reach it, so `npm ci` fails.
 */
import { describe, expect, test } from "@jest/globals"
import { readFileSync } from "node:fs"
import { join } from "node:path"

const PUBLIC_REGISTRY = "https://registry.npmjs.org/"

const lock = JSON.parse(readFileSync(join(process.cwd(), "package-lock.json"), "utf-8"))
const resolved = Object.entries(lock.packages)
  .filter(([, pkg]) => pkg.resolved)
  .map(([path, pkg]) => [path, pkg.resolved])

describe("package-lock.json", () => {
  // Guards the check below: if the lockfile shape changed and nothing was
  // found, "no bad URLs" would pass without checking anything.
  test("has resolved URLs to check", () => {
    expect(resolved.length).toBeGreaterThan(100)
  })

  test("resolves every package from the public npm registry", () => {
    const other = resolved.filter(([, url]) => !url.startsWith(PUBLIC_REGISTRY))
    expect(other).toEqual([])
  })
})
