/**
 * cangjie.js
 *
 * Logic for the Cangjie tutor: the key-to-radical map, the character data, and
 * answer checking. Cangjie types a character as 1 to 5 letter keys. Each key
 * stands for a shape (a radical), and the shapes are entered in writing order.
 */

"use strict"

import { GRADES } from "./cangjie-data.js"

// The key-to-radical map is from memory, not from a source. X is the special
// "difficult" key. Z is not used. Check against a source before relying on it.
export const KEYS = {
  A: "日",
  B: "月",
  C: "金",
  D: "木",
  E: "水",
  F: "火",
  G: "土",
  H: "竹",
  I: "戈",
  J: "十",
  K: "大",
  L: "中",
  M: "一",
  N: "弓",
  O: "人",
  P: "心",
  Q: "手",
  R: "口",
  S: "尸",
  T: "廿",
  U: "山",
  V: "女",
  W: "田",
  X: "難",
  Y: "卜",
}

// English names for the radicals, shown on the keyboard. Also from memory.
export const NAMES = {
  A: "sun",
  B: "moon",
  C: "gold",
  D: "wood",
  E: "water",
  F: "fire",
  G: "earth",
  H: "bamboo",
  I: "spear",
  J: "ten",
  K: "big",
  L: "middle",
  M: "one",
  N: "bow",
  O: "person",
  P: "heart",
  Q: "hand",
  R: "mouth",
  S: "corpse",
  T: "twenty",
  U: "mountain",
  V: "woman",
  W: "field",
  X: "difficult",
  Y: "divination",
}

// The four groups the keys are usually taught in. Also from memory.
export const GROUPS = [
  { name: "Natural elements", keys: "ABCDEFG" },
  { name: "Strokes", keys: "HIJKLMN" },
  { name: "Body", keys: "OPQR" },
  { name: "Shapes", keys: "STUVWXY" },
]

/** The physical layout of a US keyboard. Cangjie keys sit on the letter keys. */
export const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"]

/**
 * Splits a data string such as "一M 丁MN" into entries.
 *
 * @param {string} text - Space-separated tokens, each a character then its code.
 * @returns {{char: string, code: string}[]}
 */
export function parseEntries(text) {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const match = /^(\S)([A-Z]{1,5})$/u.exec(token)
      if (!match) throw new Error(`Bad Cangjie token: ${token}`)
      return { char: match[1], code: match[2] }
    })
}

/** One entry list per school grade, grade 1 first. */
export const LEVELS = GRADES.map(parseEntries)

/**
 * Turns a code into its radicals, for example "MF" into "一火".
 *
 * @param {string} code - Cangjie code, letters A to Y.
 * @returns {string}
 */
export function radicals(code) {
  return [...code].map((key) => KEYS[key] ?? "?").join("")
}

/**
 * The Quick (Sucheng) code: the first and last key of the full code. A code of
 * one or two keys stays as it is. This rule is from memory; check it.
 *
 * @param {string} code - Full Cangjie code.
 * @returns {string}
 */
export function quickCode(code) {
  return code.length <= 2 ? code : code[0] + code[code.length - 1]
}

/**
 * The code the learner has to type in a mode.
 *
 * @param {{code: string}} entry
 * @param {"quick" | "full"} mode
 * @returns {string}
 */
export function answerFor(entry, mode) {
  return mode === "quick" ? quickCode(entry.code) : entry.code
}

/**
 * Keeps the entries whose answer uses only the given keys.
 *
 * @param {{code: string}[]} entries
 * @param {string} keys - Learned keys, such as "ABCDEFG".
 * @param {"quick" | "full"} mode
 * @returns {{code: string}[]}
 */
export function usableEntries(entries, keys, mode) {
  return entries.filter((entry) => [...answerFor(entry, mode)].every((key) => keys.includes(key)))
}

/**
 * Checks what the learner typed against an entry. Case and spaces do not count.
 *
 * @param {{code: string}} entry
 * @param {string} typed
 * @param {"quick" | "full"} [mode] - Defaults to the full code.
 * @returns {boolean}
 */
export function isCorrect(entry, typed, mode = "full") {
  return typed.replace(/\s+/g, "").toUpperCase() === answerFor(entry, mode)
}

/**
 * Picks a random entry.
 *
 * @param {{char: string, code: string}[]} entries
 * @param {() => number} [random] - Returns a number in [0, 1). Injectable for tests.
 * @returns {{char: string, code: string}}
 */
export function pickEntry(entries, random = Math.random) {
  return entries[Math.floor(random() * entries.length)]
}
