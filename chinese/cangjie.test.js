/**
 * Tests for cangjie.js - the Cangjie tutor logic and data.
 */

import {
  KEYS,
  NAMES,
  GROUPS,
  ROWS,
  LEVELS,
  parseEntries,
  radicals,
  isCorrect,
  quickCode,
  answerFor,
  usableEntries,
  pickEntry,
} from "./cangjie.js"

describe("keys", () => {
  test("every key has a name and sits in exactly one group", () => {
    const grouped = GROUPS.map((g) => g.keys).join("")
    expect([...grouped].sort()).toEqual(Object.keys(KEYS).sort())
    expect(Object.keys(NAMES).sort()).toEqual(Object.keys(KEYS).sort())
  })

  test("the keyboard rows hold the 26 letters once each", () => {
    expect([...ROWS.join("")].sort().join("")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ")
  })
})

describe("data", () => {
  test("has two grades with several hundred entries each", () => {
    expect(LEVELS).toHaveLength(2)
    expect(LEVELS[0]).toHaveLength(460)
    expect(LEVELS[1]).toHaveLength(510)
  })

  test("every code uses only keys from the key map", () => {
    for (const entries of LEVELS) {
      for (const { char, code } of entries) {
        for (const key of code) {
          expect(KEYS[key]).toBeDefined()
        }
        expect(char).toMatch(/\p{Script=Han}/u)
      }
    }
  })

  test("known codes are present", () => {
    // Codes checked by hand: 一 is M, 人 is O, 中 is L, 上 is YM.
    const all = new Map(LEVELS.flat().map((e) => [e.char, e.code]))
    expect(all.get("一")).toBe("M")
    expect(all.get("人")).toBe("O")
    expect(all.get("中")).toBe("L")
    expect(all.get("上")).toBe("YM")
  })
})

describe("parseEntries", () => {
  test("splits tokens into character and code", () => {
    expect(parseEntries("一M 丁MN")).toEqual([
      { char: "一", code: "M" },
      { char: "丁", code: "MN" },
    ])
  })

  test("rejects a token with no code", () => {
    expect(() => parseEntries("一")).toThrow("Bad Cangjie token")
  })
})

describe("radicals", () => {
  test("maps each key to its radical", () => {
    expect(radicals("MF")).toBe("一火")
  })

  test("shows ? for an unknown key", () => {
    expect(radicals("Z")).toBe("?")
  })
})

describe("isCorrect", () => {
  const entry = { char: "不", code: "MF" }

  test("accepts the code in any case, with spaces", () => {
    expect(isCorrect(entry, "MF")).toBe(true)
    expect(isCorrect(entry, "mf")).toBe(true)
    expect(isCorrect(entry, " m f ")).toBe(true)
  })

  test("rejects a wrong or partial code", () => {
    expect(isCorrect(entry, "M")).toBe(false)
    expect(isCorrect(entry, "MFF")).toBe(false)
    expect(isCorrect(entry, "")).toBe(false)
  })
})

describe("quick mode", () => {
  test("quickCode keeps the first and last key", () => {
    expect(quickCode("EBCD")).toBe("ED")
    expect(quickCode("YMA")).toBe("YA")
    expect(quickCode("MF")).toBe("MF")
    expect(quickCode("M")).toBe("M")
  })

  test("answerFor and isCorrect follow the mode", () => {
    const entry = { char: "深", code: "EBCD" }
    expect(answerFor(entry, "full")).toBe("EBCD")
    expect(answerFor(entry, "quick")).toBe("ED")
    expect(isCorrect(entry, "ed", "quick")).toBe(true)
    expect(isCorrect(entry, "ED", "full")).toBe(false)
    expect(isCorrect(entry, "EBCD")).toBe(true)
  })
})

describe("usableEntries", () => {
  const entries = parseEntries("明AB 休OD 深EBCD")

  test("keeps entries whose answer uses only learned keys", () => {
    expect(usableEntries(entries, "ABCDEFG", "full").map((e) => e.char)).toEqual(["明", "深"])
    expect(usableEntries(entries, "ABCDEFG", "quick").map((e) => e.char)).toEqual(["明", "深"])
    expect(usableEntries(entries, "AB", "full").map((e) => e.char)).toEqual(["明"])
  })

  test("quick mode needs fewer keys than full mode", () => {
    expect(usableEntries(entries, "ED", "quick").map((e) => e.char)).toEqual(["深"])
    expect(usableEntries(entries, "ED", "full")).toEqual([])
  })

  test("every lesson has characters to drill, in both modes", () => {
    let keys = ""
    for (const group of GROUPS) {
      keys += group.keys
      expect(usableEntries(LEVELS.flat(), keys, "quick").length).toBeGreaterThan(10)
      expect(usableEntries(LEVELS.flat(), keys, "full").length).toBeGreaterThan(10)
    }
  })
})

describe("pickEntry", () => {
  const entries = parseEntries("一M 丁MN 七JU")

  test("uses the random value to choose", () => {
    expect(pickEntry(entries, () => 0).char).toBe("一")
    expect(pickEntry(entries, () => 0.99).char).toBe("七")
  })
})
