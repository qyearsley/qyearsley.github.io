/**
 * @jest-environment node
 */
import { afterEach, beforeEach, describe, expect, jest, test } from "@jest/globals"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import {
  escapeRegex,
  buildTextPattern,
  clean,
  copyTree,
  discoverTranslatablePages,
  discoverToolPages,
  findDuplicateKeys,
  findFiles,
  generatePagesRegistry,
  generateSitemap,
  injectLangMeta,
  injectPageFooter,
  lastCommitDate,
  sourceUrl,
  historyUrl,
  injectTranslatedPaths,
  loadTranslations,
  rewriteRelativePaths,
  reportStaleCommonKeys,
  translateContent,
  translateHtml,
  validateLinks,
  checkUntranslated,
  computeBuildId,
  addCacheBustToHtml,
  rewriteJsImports,
  findRelativeImportSpecifiers,
  applyCacheBusting,
  TRANSLATABLE_PAGES,
  TRANSLATED_URLS,
} from "./build.js"

// Helper: write a file under a base dir, creating parents as needed.
function writeFile(base, relPath, content) {
  const full = join(base, relPath)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, content)
  return full
}

describe("escapeRegex", () => {
  test("escapes special regex characters", () => {
    expect(escapeRegex("a.b")).toBe("a\\.b")
    expect(escapeRegex("a+b")).toBe("a\\+b")
    expect(escapeRegex("(a|b)")).toBe("\\(a\\|b\\)")
    expect(escapeRegex("a[0]")).toBe("a\\[0\\]")
  })

  test("leaves plain text unchanged", () => {
    expect(escapeRegex("hello world")).toBe("hello world")
    expect(escapeRegex("About")).toBe("About")
  })
})

describe("buildTextPattern", () => {
  test("normalizes whitespace to flexible pattern", () => {
    const pattern = buildTextPattern("hello  world")
    expect("hello world").toMatch(new RegExp(pattern))
    expect("hello  world").toMatch(new RegExp(pattern))
    expect("hello\nworld").toMatch(new RegExp(pattern))
  })

  test("trims leading/trailing whitespace", () => {
    const pattern = buildTextPattern("  About  ")
    expect("About").toMatch(new RegExp(pattern))
  })

  test("handles ampersand ambiguity", () => {
    const pattern = buildTextPattern("Projects & Experiments")
    expect("Projects & Experiments").toMatch(new RegExp(pattern))
    expect("Projects &amp; Experiments").toMatch(new RegExp(pattern))
  })

  test("escapes special characters in text", () => {
    const pattern = buildTextPattern("0.1 + 0.2")
    expect("0.1 + 0.2").toMatch(new RegExp(pattern))
    expect("0X1 + 0X2").not.toMatch(new RegExp(pattern))
  })

  test("handles multiline text", () => {
    const pattern = buildTextPattern("I am a software engineer.\n    I enjoy building tools.")
    expect("I am a software engineer. I enjoy building tools.").toMatch(new RegExp(pattern))
  })

  test("matches across long whitespace runs and mixed whitespace types", () => {
    const pattern = buildTextPattern("hello world")
    expect("hello\t\tworld").toMatch(new RegExp(pattern))
    expect("hello          world").toMatch(new RegExp(pattern))
    expect("hello\n\n  \t  world").toMatch(new RegExp(pattern))
  })

  test("matches inline markup inside a key", () => {
    const pattern = buildTextPattern("the <strong>head</strong> cell")
    expect("the <strong>head</strong> cell").toMatch(new RegExp(pattern))
    expect("the <em>head</em> cell").not.toMatch(new RegExp(pattern))
  })

  test("tolerates Prettier wrapping the closing bracket of a tag", () => {
    const pattern = buildTextPattern('see <a href="/x.txt">the data</a>.')
    expect('see <a href="/x.txt">the data</a>.').toMatch(new RegExp(pattern))
    expect('see <a href="/x.txt"\n              >the data</a\n            >.').toMatch(
      new RegExp(pattern),
    )
  })

  test("does not treat a less-than sign in prose as a tag", () => {
    const pattern = buildTextPattern("values where a < b hold")
    expect("values where a < b hold").toMatch(new RegExp(pattern))
    expect("values where a <b hold").not.toMatch(new RegExp(pattern))
  })
})

describe("findDuplicateKeys", () => {
  test("returns nothing for a file with unique keys", () => {
    const json = '{\n  "a": "1",\n  "b": "2"\n}'
    expect(findDuplicateKeys(json)).toEqual([])
  })

  test("finds a repeated key", () => {
    const json = '{\n  "Generate": "生成",\n  "Other": "其他",\n  "Generate": "生成"\n}'
    expect(findDuplicateKeys(json)).toEqual(["Generate"])
  })

  test("finds several repeated keys", () => {
    const json = '{\n  "a": "1",\n  "b": "2",\n  "a": "1",\n  "b": "2"\n}'
    expect(findDuplicateKeys(json)).toEqual(["a", "b"])
  })

  test("ignores keys appearing in values", () => {
    const json = '{\n  "a": "see \\"a\\" above",\n  "b": "2"\n}'
    expect(findDuplicateKeys(json)).toEqual([])
  })

  test("handles keys containing escaped quotes", () => {
    const json = '{\n  "say \\"hi\\"": "1",\n  "say \\"hi\\"": "1"\n}'
    expect(findDuplicateKeys(json)).toEqual(['say \\"hi\\"'])
  })
})

describe("translateHtml", () => {
  const emptyCommon = new Set()

  test("replaces lang attribute", () => {
    const html = '<html lang="en"><head></head><body><header></header></body></html>'
    const result = translateHtml(html, {}, "test.html", emptyCommon)
    expect(result).toContain('lang="zh"')
  })

  test("replaces title when _title is provided", () => {
    const html =
      '<html lang="en"><head><title>My Page</title></head><body><header></header></body></html>'
    const result = translateHtml(html, { _title: "我的页面" }, "test.html", emptyCommon)
    expect(result).toContain("<title>我的页面</title>")
  })

  test("replaces meta description", () => {
    const html =
      '<html lang="en"><head><meta name="description" content="English desc" /></head><body><header></header></body></html>'
    const result = translateHtml(html, { _description: "中文描述" }, "test.html", emptyCommon)
    expect(result).toContain('content="中文描述"')
  })

  test("replaces text content between tags", () => {
    const html = '<html lang="en"><head></head><body><header></header><h2>About</h2></body></html>'
    const result = translateHtml(html, { About: "关于" }, "test.html", emptyCommon)
    expect(result).toContain(">关于<")
  })

  test("handles multiline text content", () => {
    const html =
      '<html lang="en"><head></head><body><header></header><p>\n    Hello world\n  </p></body></html>'
    const result = translateHtml(html, { "Hello world": "你好世界" }, "test.html", emptyCommon)
    expect(result).toContain("你好世界")
    expect(result).not.toContain("Hello world")
  })

  test("replaces longer matches before shorter ones", () => {
    const html =
      '<html lang="en"><head></head><body><header></header>' +
      "<h2>Experiments and Tools</h2>" +
      "<span>Experiments</span></body></html>"
    const result = translateHtml(
      html,
      { "Experiments and Tools": "实验与工具", Experiments: "实验" },
      "test.html",
      emptyCommon,
    )
    expect(result).toContain(">实验与工具<")
    expect(result).toContain(">实验<")
  })

  test("rewrites internal links to /zh/ equivalents", () => {
    const html =
      '<html lang="en"><head></head><body><header></header>' +
      '<a href="/games/index.html">Games</a></body></html>'
    const result = translateHtml(html, {}, "test.html", emptyCommon)
    expect(result).toContain('href="/zh/games/index.html"')
  })

  test("does not rewrite external or untranslated links", () => {
    const html =
      '<html lang="en"><head></head><body><header></header>' +
      '<a href="https://github.com">GH</a>' +
      '<a href="/some/random/page.html">X</a></body></html>'
    const result = translateHtml(html, {}, "test.html", emptyCommon)
    expect(result).toContain('href="https://github.com"')
    expect(result).toContain('href="/some/random/page.html"')
  })

  test("adds hreflang tags", () => {
    const html = '<html lang="en"><head></head><body><header></header></body></html>'
    const result = translateHtml(html, {}, "index.html", emptyCommon)
    expect(result).toContain('hreflang="en"')
    expect(result).toContain('hreflang="zh"')
    expect(result).toContain('hreflang="x-default"')
  })

  test("injects language switcher", () => {
    const html = '<html lang="en"><head></head><body><header></header></body></html>'
    const result = translateHtml(html, {}, "index.html", emptyCommon)
    expect(result).toContain("lang-switch")
    expect(result).toContain("English")
  })

  test("wraps language switcher in header-controls div", () => {
    const html = '<html lang="en"><head></head><body><header></header></body></html>'
    const result = translateHtml(html, {}, "index.html", emptyCommon)
    expect(result).toContain('class="header-controls"')
    expect(result).toMatch(/header-controls[\s\S]*lang-switch/)
  })

  test("handles &amp; in HTML content", () => {
    const html =
      '<html lang="en"><head></head><body><header></header>' +
      "<h2>Projects &amp; Experiments</h2></body></html>"
    const result = translateHtml(
      html,
      { "Projects & Experiments": "项目与实验" },
      "test.html",
      emptyCommon,
    )
    expect(result).toContain("项目与实验")
  })

  test("skips entries where english equals chinese", () => {
    const html =
      '<html lang="en"><head></head><body><header></header>' +
      "<span>JavaScript</span></body></html>"
    const result = translateHtml(html, { JavaScript: "JavaScript" }, "test.html", emptyCommon)
    expect(result).toContain(">JavaScript<")
  })
})

describe("TRANSLATED_URLS", () => {
  test("includes root URL", () => {
    expect(TRANSLATED_URLS.has("/")).toBe(true)
  })

  test("includes both /dir/ and /dir/index.html forms", () => {
    expect(TRANSLATED_URLS.has("/games/")).toBe(true)
    expect(TRANSLATED_URLS.has("/games/index.html")).toBe(true)
  })

  test("includes non-index HTML pages", () => {
    expect(TRANSLATED_URLS.has("/javascript/truth-tables.html")).toBe(true)
    expect(TRANSLATED_URLS.has("/404.html")).toBe(true)
  })

  test("does not include non-existent pages", () => {
    expect(TRANSLATED_URLS.has("/nonexistent.html")).toBe(false)
  })
})

describe("checkUntranslated", () => {
  test("returns empty for fully Chinese content", () => {
    const html = "<body><p>这是中文内容</p></body>"
    expect(checkUntranslated(html)).toEqual([])
  })

  test("flags English sentences in body", () => {
    const html = "<body><p>This is clearly untranslated English text here</p></body>"
    const warnings = checkUntranslated(html)
    expect(warnings.length).toBe(1)
    expect(warnings[0]).toContain("untranslated English")
  })

  test("ignores short text fragments", () => {
    const html = "<body><span>OK fine</span></body>"
    expect(checkUntranslated(html)).toEqual([])
  })

  test("ignores URLs", () => {
    const html = "<body><a>https://example.com/some/long/path/here</a></body>"
    expect(checkUntranslated(html)).toEqual([])
  })

  test("ignores identifiers and email-like text", () => {
    const html = "<body><code>some.module.function.name</code></body>"
    expect(checkUntranslated(html)).toEqual([])
  })

  test("ignores text inside script and style tags", () => {
    const html =
      "<body><script>const message = 'this should not be flagged at all'</script><p>中文</p></body>"
    expect(checkUntranslated(html)).toEqual([])
  })

  test("ignores single-word text even if long", () => {
    const html = "<body><span>Internationalization</span></body>"
    expect(checkUntranslated(html)).toEqual([])
  })

  test("returns empty when no body tag exists", () => {
    const html = "<div>some random text that is english</div>"
    expect(checkUntranslated(html)).toEqual([])
  })

  test("ignores parenthesized word lists", () => {
    const html = "<body><span>(width, height, depth)</span></body>"
    expect(checkUntranslated(html)).toEqual([])
  })
})

describe("sourceUrl and historyUrl", () => {
  const repo = "https://github.com/qyearsley/qyearsley.github.io"

  test("a single-file page links to its file", () => {
    expect(sourceUrl("javascript/coin-flipper.html")).toBe(
      `${repo}/blob/main/javascript/coin-flipper.html`,
    )
    expect(historyUrl("javascript/coin-flipper.html")).toBe(
      `${repo}/commits/main/javascript/coin-flipper.html`,
    )
  })

  test("a folder index links to its folder", () => {
    expect(sourceUrl("javascript/logic-engine/index.html")).toBe(
      `${repo}/tree/main/javascript/logic-engine/`,
    )
    expect(sourceUrl("javascript/index.html")).toBe(`${repo}/tree/main/javascript/`)
    expect(historyUrl("resume/index.html")).toBe(`${repo}/commits/main/resume/`)
  })
})

describe("injectPageFooter", () => {
  const docHtml = "<body><header></header><main>x</main></body>"

  test("adds Source and History links after main", () => {
    const result = injectPageFooter(docHtml, "javascript/coin-flipper.html")
    expect(result).toMatch(/<\/main>\s*<footer class="page-footer">/)
    expect(result).toContain(">Source</a>")
    expect(result).toContain(">History</a>")
    expect(result.match(/page-footer/g)).toHaveLength(1)
  })

  test("skips pages with no header (games)", () => {
    const game = "<body><main>x</main></body>"
    expect(injectPageFooter(game, "games/seasons/index.html")).toBe(game)
  })

  test("skips the homepage and 404", () => {
    expect(injectPageFooter(docHtml, "index.html")).toBe(docHtml)
    expect(injectPageFooter(docHtml, "404.html")).toBe(docHtml)
  })

  test("a translated page keeps the English source URL and translates the labels", () => {
    const html = injectPageFooter(docHtml, "javascript/coin-flipper.html")
    const zh = translateHtml(
      html,
      { Source: "源代码", History: "修改历史" },
      "javascript/coin-flipper.html",
      new Set(),
      new Set(),
    )
    expect(zh).toContain(">源代码</a>")
    expect(zh).toContain(">修改历史</a>")
    expect(zh).toContain("/blob/main/javascript/coin-flipper.html")
  })

  test("shows the updated date when given, and translates its label", () => {
    const html = injectPageFooter(docHtml, "javascript/coin-flipper.html", "2026-11-19")
    expect(html).toContain('<time datetime="2026-11-19">2026-11-19</time>')
    const zh = translateHtml(
      html,
      { Updated: "更新于" },
      "javascript/coin-flipper.html",
      new Set(),
      new Set(),
    )
    expect(zh).toContain("<span>更新于</span>")
  })

  test("omits the date when there is none", () => {
    expect(injectPageFooter(docHtml, "javascript/coin-flipper.html")).not.toContain("<time")
  })
})

describe("lastCommitDate", () => {
  test("returns an ISO date for a committed page", () => {
    expect(lastCommitDate("javascript/coin-flipper.html")).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  test("returns null for a page git does not know", () => {
    expect(lastCommitDate("no/such/page.html")).toBeNull()
  })
})

describe("rewriteRelativePaths", () => {
  test("rewrites relative href to absolute", () => {
    const html = '<a href="page.html">Link</a>'
    const result = rewriteRelativePaths(html, "games/index.html")
    expect(result).toContain('href="/games/page.html"')
  })

  test("rewrites relative src to absolute", () => {
    const html = '<img src="logo.png" />'
    const result = rewriteRelativePaths(html, "javascript/app/index.html")
    expect(result).toContain('src="/javascript/app/logo.png"')
  })

  test("does not rewrite absolute paths", () => {
    const html = '<a href="/games/index.html">Games</a>'
    const result = rewriteRelativePaths(html, "index.html")
    expect(result).toContain('href="/games/index.html"')
  })

  test("does not rewrite protocol URLs", () => {
    const html = '<a href="https://example.com">External</a>'
    const result = rewriteRelativePaths(html, "games/index.html")
    expect(result).toContain('href="https://example.com"')
  })

  test("does not rewrite fragment-only hrefs", () => {
    const html = '<a href="#section">Jump</a>'
    const result = rewriteRelativePaths(html, "games/index.html")
    expect(result).toContain('href="#section"')
  })

  test("rewrites ES module from './' imports", () => {
    const html = `<script type="module">import { foo } from "./utils.js"</script>`
    const result = rewriteRelativePaths(html, "javascript/app/index.html")
    expect(result).toContain('from "/javascript/app/utils.js"')
  })

  test("does not rewrite non-relative module imports", () => {
    const html = `<script type="module">import { foo } from "/shared/utils.js"</script>`
    const result = rewriteRelativePaths(html, "games/index.html")
    expect(result).toContain('from "/shared/utils.js"')
  })
})

describe("injectLangMeta", () => {
  const baseHtml = "<head></head><body><header></header></body>"

  test("adds hreflang tags for en target", () => {
    const result = injectLangMeta(baseHtml, "games/index.html", "en")
    expect(result).toContain('hreflang="en" href="/games/index.html"')
    expect(result).toContain('hreflang="zh" href="/zh/games/index.html"')
    expect(result).toContain('hreflang="x-default" href="/games/index.html"')
  })

  test("adds hreflang tags for zh target", () => {
    const result = injectLangMeta(baseHtml, "index.html", "zh")
    expect(result).toContain('hreflang="en" href="/index.html"')
    expect(result).toContain('hreflang="zh" href="/zh/index.html"')
  })

  test("injects English switcher on zh pages", () => {
    const result = injectLangMeta(baseHtml, "index.html", "zh")
    expect(result).toContain("English")
    expect(result).toContain('lang="en"')
    expect(result).toContain('href="/index.html"')
  })

  test("injects Chinese switcher on en pages", () => {
    const result = injectLangMeta(baseHtml, "index.html", "en")
    expect(result).toContain("中文")
    expect(result).toContain('lang="zh"')
    expect(result).toContain('href="/zh/index.html"')
  })

  test("places hreflang before closing head tag", () => {
    const result = injectLangMeta(baseHtml, "index.html", "en")
    const headEnd = result.indexOf("</head>")
    const hreflang = result.indexOf("hreflang")
    expect(hreflang).toBeLessThan(headEnd)
  })

  test("places switcher before closing header tag", () => {
    const result = injectLangMeta(baseHtml, "index.html", "en")
    const headerEnd = result.indexOf("</header>")
    const switcher = result.indexOf("lang-switch")
    expect(switcher).toBeLessThan(headerEnd)
  })

  // The second mount point. A game is a full-screen app with no `<header>`, so
  // it marks a spot instead. Before the slot existed the `</header>` replacement
  // found nothing and failed silently -- no game page had a switcher at all.
  describe("the lang-slot mount point", () => {
    const slotHtml = '<head></head><body><div class="lang-slot"></div></body>'

    test("fills the slot on a page with no header", () => {
      const result = injectLangMeta(slotHtml, "games/seasons/index.html", "en")
      expect(result).toContain(
        '<div class="lang-slot"><a href="/zh/games/seasons/index.html" class="lang-switch" lang="zh">中文</a></div>',
      )
    })

    test("fills the slot on the zh side too", () => {
      const result = injectLangMeta(slotHtml, "games/seasons/index.html", "zh")
      expect(result).toContain('href="/games/seasons/index.html"')
      expect(result).toContain("English")
    })

    test("adds no header-controls wrapper, since there is no header", () => {
      expect(injectLangMeta(slotHtml, "index.html", "en")).not.toContain("header-controls")
    })

    // A page with both is a page mid-migration. The header wins, so a document
    // page that happens to carry a slot does not get two switchers.
    test("a header beats a slot", () => {
      const both = '<head></head><body><header></header><div class="lang-slot"></div></body>'
      const result = injectLangMeta(both, "index.html", "en")
      expect(result.match(/lang-switch/g)).toHaveLength(1)
      expect(result).toContain('<div class="lang-slot"></div>')
    })

    test("leaves a page with neither mount point alone", () => {
      const bare = "<head></head><body><p>nothing</p></body>"
      const result = injectLangMeta(bare, "index.html", "en")
      expect(result).toContain("hreflang")
      expect(result).not.toContain("lang-switch")
    })
  })
})

// ── File-system tests ─────────────────────────────────────────────
// Each suite gets a fresh temp directory so tests are isolated and
// safely runnable in parallel.

describe("clean", () => {
  let tmp

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-clean-"))
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("removes the target directory and its contents recursively", () => {
    const target = join(tmp, "out")
    writeFile(target, "a.html", "<p>1</p>")
    writeFile(target, "nested/deep/b.html", "<p>2</p>")
    expect(existsSync(target)).toBe(true)

    clean(target)

    expect(existsSync(target)).toBe(false)
  })

  test("is a no-op when the directory does not exist", () => {
    const target = join(tmp, "does-not-exist")
    expect(() => clean(target)).not.toThrow()
    expect(existsSync(target)).toBe(false)
  })
})

describe("copyTree", () => {
  let tmp, src, dest

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-copy-"))
    src = join(tmp, "src")
    dest = join(tmp, "dest")
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("copies regular files and nested directories", () => {
    writeFile(src, "index.html", "<p>root</p>")
    writeFile(src, "nested/page.html", "<p>nested</p>")
    writeFile(src, "css/style.css", "body{}")

    copyTree(src, dest)

    expect(readFileSync(join(dest, "index.html"), "utf-8")).toBe("<p>root</p>")
    expect(readFileSync(join(dest, "nested/page.html"), "utf-8")).toBe("<p>nested</p>")
    expect(readFileSync(join(dest, "css/style.css"), "utf-8")).toBe("body{}")
  })

  test("skips dotfiles and dotdirectories", () => {
    writeFile(src, ".env", "SECRET=1")
    writeFile(src, ".git/HEAD", "ref")
    writeFile(src, "keep.html", "<p>ok</p>")

    copyTree(src, dest)

    expect(existsSync(join(dest, ".env"))).toBe(false)
    expect(existsSync(join(dest, ".git"))).toBe(false)
    expect(existsSync(join(dest, "keep.html"))).toBe(true)
  })

  test("skips dev-only directories (node_modules, dist, docs, coverage, __tests__)", () => {
    writeFile(src, "node_modules/foo/package.json", "{}")
    writeFile(src, "dist/old.html", "stale")
    writeFile(src, "docs/development.md", "# Dev")
    writeFile(src, "coverage/index.html", "report")
    writeFile(src, "__tests__/helper.js", "// helper")
    writeFile(src, "games/life-garden/__tests__/grid.test.js", "// test")
    writeFile(src, "site.html", "<p>ok</p>")

    copyTree(src, dest)

    expect(existsSync(join(dest, "node_modules"))).toBe(false)
    expect(existsSync(join(dest, "dist"))).toBe(false)
    expect(existsSync(join(dest, "docs"))).toBe(false)
    expect(existsSync(join(dest, "coverage"))).toBe(false)
    expect(existsSync(join(dest, "__tests__"))).toBe(false)
    expect(existsSync(join(dest, "games/life-garden/__tests__"))).toBe(false)
    expect(existsSync(join(dest, "site.html"))).toBe(true)
  })

  test("skips build configuration files at any depth", () => {
    writeFile(src, "package.json", "{}")
    writeFile(src, "package-lock.json", "{}")
    writeFile(src, "eslint.config.js", "export default []")
    writeFile(src, "build.js", "// build")
    writeFile(src, "build.test.js", "// tests")
    writeFile(src, "CLAUDE.md", "# Notes")
    writeFile(src, ".htmlhintrc", "{}")
    writeFile(src, "index.html", "<p>ok</p>")

    copyTree(src, dest)

    for (const f of [
      "package.json",
      "package-lock.json",
      "eslint.config.js",
      "build.js",
      "build.test.js",
      "CLAUDE.md",
      ".htmlhintrc",
    ]) {
      expect(existsSync(join(dest, f))).toBe(false)
    }
    expect(existsSync(join(dest, "index.html"))).toBe(true)
  })

  test("skips translation source files (*.zh.json, zh-common.json)", () => {
    writeFile(src, "zh-common.json", '{"a":"b"}')
    writeFile(src, "page.zh.json", '{"_title":"中文"}')
    writeFile(src, "nested/sub.zh.json", "{}")
    writeFile(src, "page.html", "<p>ok</p>")

    copyTree(src, dest)

    expect(existsSync(join(dest, "zh-common.json"))).toBe(false)
    expect(existsSync(join(dest, "page.zh.json"))).toBe(false)
    expect(existsSync(join(dest, "nested/sub.zh.json"))).toBe(false)
    expect(existsSync(join(dest, "page.html"))).toBe(true)
  })

  test("skips test files at any depth", () => {
    writeFile(src, "build.test.js", "// tests")
    writeFile(src, "shared/utils.test.js", "// tests")
    writeFile(src, "games/life-garden/js/grid.test.js", "// tests")
    writeFile(src, "shared/utils.js", "export {}")

    copyTree(src, dest)

    expect(existsSync(join(dest, "build.test.js"))).toBe(false)
    expect(existsSync(join(dest, "shared/utils.test.js"))).toBe(false)
    expect(existsSync(join(dest, "games/life-garden/js/grid.test.js"))).toBe(false)
    expect(existsSync(join(dest, "shared/utils.js"))).toBe(true)
  })

  test("skips markdown files at any depth", () => {
    writeFile(src, "README.md", "# Site")
    writeFile(src, "CLAUDE.md", "# Notes")
    writeFile(src, "javascript/ideas.md", "# Personal notes")
    writeFile(src, "games/times-trail/README.md", "# Game")
    writeFile(src, "index.html", "<p>ok</p>")

    copyTree(src, dest)

    for (const f of [
      "README.md",
      "CLAUDE.md",
      "javascript/ideas.md",
      "games/times-trail/README.md",
    ]) {
      expect(existsSync(join(dest, f))).toBe(false)
    }
    expect(existsSync(join(dest, "index.html"))).toBe(true)
  })

  test("skips resume.md and template.html (the resume is rendered from the source tree)", () => {
    writeFile(src, "resume/resume.md", "# Resume")
    writeFile(src, "resume/template.html", "{{CONTENT}}")

    copyTree(src, dest)

    expect(existsSync(join(dest, "resume/resume.md"))).toBe(false)
    expect(existsSync(join(dest, "resume/template.html"))).toBe(false)
  })

  test("keeps extensionless files such as LICENSE", () => {
    writeFile(src, "LICENSE", "MIT")

    copyTree(src, dest)

    expect(readFileSync(join(dest, "LICENSE"), "utf-8")).toBe("MIT")
  })

  test("leaves no test file, __tests__ directory, or markdown anywhere in the output", () => {
    writeFile(src, "index.html", "<p>ok</p>")
    writeFile(src, "README.md", "# Site")
    writeFile(src, "shared/nav.js", "export {}")
    writeFile(src, "shared/nav.test.js", "// tests")
    writeFile(src, "shared/__tests__/nav.spec.js", "// tests")
    writeFile(src, "games/number-garden/js/README.md", "# Notes")

    copyTree(src, dest)

    const copied = readdirSync(dest, { recursive: true }).map((p) => p.replace(/\\/g, "/"))
    expect(copied.filter((p) => p.endsWith(".test.js"))).toEqual([])
    expect(copied.filter((p) => p.endsWith(".md"))).toEqual([])
    expect(copied.filter((p) => p.split("/").includes("__tests__"))).toEqual([])
    expect(copied).toContain("index.html")
    expect(copied).toContain("shared/nav.js")
  })

  test("creates the destination directory if it does not exist", () => {
    writeFile(src, "a.html", "1")
    expect(existsSync(dest)).toBe(false)

    copyTree(src, dest)

    expect(existsSync(dest)).toBe(true)
  })
})

describe("findFiles", () => {
  let tmp

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-find-"))
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("returns all .html files in nested directories", () => {
    writeFile(tmp, "index.html", "")
    writeFile(tmp, "a/b.html", "")
    writeFile(tmp, "a/c/d.html", "")

    const files = findFiles(tmp, ".html")
      .map((f) => f.slice(tmp.length).replace(/\\/g, "/"))
      .sort()

    expect(files).toEqual(["/a/b.html", "/a/c/d.html", "/index.html"])
  })

  test("ignores non-html files", () => {
    writeFile(tmp, "page.html", "")
    writeFile(tmp, "style.css", "")
    writeFile(tmp, "data.json", "")
    writeFile(tmp, "README.md", "")

    const files = findFiles(tmp, ".html")

    expect(files).toHaveLength(1)
    expect(files[0]).toMatch(/page\.html$/)
  })

  test("returns empty array for an empty directory", () => {
    expect(findFiles(tmp, ".html")).toEqual([])
  })

  test("filters by the extension it is given", () => {
    writeFile(tmp, "a/app.js", "")
    writeFile(tmp, "page.html", "")

    expect(findFiles(tmp, ".js")).toHaveLength(1)
  })
})

describe("loadTranslations", () => {
  let tmp

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-load-"))
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("throws when zh-common.json is absent", () => {
    expect(() => loadTranslations(tmp)).toThrow(/ENOENT/)
  })

  test("loads zh-common.json into common", () => {
    writeFile(tmp, "zh-common.json", JSON.stringify({ Home: "首页", _title: "标题" }))

    const data = loadTranslations(tmp)

    expect(data.common).toEqual({ Home: "首页", _title: "标题" })
    expect(data.pages).toEqual({})
  })

  test("loads per-page translations co-located with HTML output paths", () => {
    writeFile(tmp, "zh-common.json", "{}")
    writeFile(tmp, "index.zh.json", JSON.stringify({ _title: "首页" }))
    writeFile(tmp, "games/index.zh.json", JSON.stringify({ _title: "游戏" }))

    const data = loadTranslations(tmp)

    expect(data.pages["index.html"]).toEqual({ _title: "首页" })
    expect(data.pages["games/index.html"]).toEqual({ _title: "游戏" })
  })

  test("only includes pages that have a .zh.json (auto-discovered)", () => {
    writeFile(tmp, "zh-common.json", "{}")
    writeFile(tmp, "index.zh.json", "{}")

    const data = loadTranslations(tmp)

    expect(Object.keys(data.pages)).toEqual(["index.html"])
  })

  test("propagates JSON parse errors with a useful message", () => {
    writeFile(tmp, "zh-common.json", "{ not valid json")

    expect(() => loadTranslations(tmp)).toThrow(SyntaxError)
  })
})

describe("translateContent", () => {
  const noCommon = new Set()

  test("replaces title content", () => {
    const html = "<title>Hello</title>"
    const result = translateContent(html, { _title: "你好" }, "test.html", noCommon)
    expect(result).toBe("<title>你好</title>")
  })

  test("replaces meta description content attribute", () => {
    const html = '<meta name="description" content="A site" />'
    const result = translateContent(html, { _description: "网站" }, "test.html", noCommon)
    expect(result).toContain('content="网站"')
  })

  test("translates a sentence broken by inline markup, keeping the markup", () => {
    const html = "<li>\n  The head is the <strong>cursor</strong> of the machine.\n</li>"
    const result = translateContent(
      html,
      {
        "The head is the <strong>cursor</strong> of the machine.":
          "读写头是机器的<strong>光标</strong>。",
      },
      "test.html",
      noCommon,
    )
    expect(result).toContain("读写头是机器的<strong>光标</strong>。")
    expect(result).not.toContain("cursor")
  })

  test("translates a sentence broken by a link, leaving the href for rewriting", () => {
    const html = '<p>See <a href="/games/">the games</a> for more.</p>'
    const result = translateContent(
      html,
      { 'See <a href="/games/">the games</a> for more.': '详见<a href="/games/">游戏</a>。' },
      "test.html",
      noCommon,
    )
    expect(result).toBe('<p>详见<a href="/games/">游戏</a>。</p>')
  })

  test("does not warn on missing common keys", () => {
    const html = "<h1>Header</h1>"
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {})

    const commonKeys = new Set(["Home"]) // present in common but not in html
    translateContent(html, { Home: "首页" }, "page.html", commonKeys)

    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  test("warns on missing page-specific keys", () => {
    const html = "<h1>Header</h1>"
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {})

    translateContent(html, { Missing: "缺失" }, "page.html", new Set())

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"Missing"'))
    warn.mockRestore()
  })

  test("sorts entries longest-first to prevent partial replacements", () => {
    const html = "<p>Tools</p><p>Tools and Games</p>"
    const result = translateContent(
      html,
      { Tools: "工具", "Tools and Games": "工具与游戏" },
      "p.html",
      noCommon,
    )
    expect(result).toContain(">工具<")
    expect(result).toContain(">工具与游戏<")
    expect(result).not.toContain("Tools")
  })

  test("skips entries where english equals chinese (preserves identical strings)", () => {
    const html = "<code>JavaScript</code>"
    const result = translateContent(html, { JavaScript: "JavaScript" }, "p.html", noCommon)
    expect(result).toBe(html)
  })

  test("records the common keys that matched, for the whole-build staleness check", () => {
    const commonKeys = new Set(["Home", "Contact"])
    const matched = new Set()

    translateContent(
      "<a>Home</a>",
      { Home: "首页", Contact: "联系" },
      "p.html",
      commonKeys,
      matched,
    )

    expect([...matched]).toEqual(["Home"])
  })
})

describe("reportStaleCommonKeys", () => {
  test("warns about a common key that matched no page at all", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {})

    const stale = reportStaleCommonKeys(new Set(["Home", "Me on the Web"]), new Set(["Home"]))

    expect(stale).toEqual(["Me on the Web"])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"Me on the Web"'))
    warn.mockRestore()
  })

  test("says nothing when every common key matched somewhere", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {})

    expect(reportStaleCommonKeys(new Set(["Home"]), new Set(["Home"]))).toEqual([])

    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe("generateSitemap", () => {
  let tmp

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-sitemap-"))
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("writes sitemap.xml with valid XML structure", () => {
    writeFile(tmp, "index.html", "<p/>")
    writeFile(tmp, "404.html", "<p/>")

    generateSitemap(tmp)

    const xml = readFileSync(join(tmp, "sitemap.xml"), "utf-8")
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(xml).toContain("<urlset")
    expect(xml).toContain("</urlset>")
    expect(xml.endsWith("\n")).toBe(true)
  })

  test("normalizes /foo/index.html to /foo/", () => {
    writeFile(tmp, "games/index.html", "<p/>")

    generateSitemap(tmp)

    const xml = readFileSync(join(tmp, "sitemap.xml"), "utf-8")
    expect(xml).toContain("<loc>https://qyearsley.github.io/games/</loc>")
    expect(xml).not.toContain("/games/index.html")
  })

  test("excludes /zh/ pages from the urls listed (they appear only as alternates)", () => {
    writeFile(tmp, "index.html", "<p/>")
    writeFile(tmp, "zh/index.html", "<p/>")

    generateSitemap(tmp)

    const xml = readFileSync(join(tmp, "sitemap.xml"), "utf-8")
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    expect(locs).toEqual(["https://qyearsley.github.io/"])
  })

  test("emits hreflang alternates for pages that have a /zh/ counterpart", () => {
    writeFile(tmp, "index.html", "<p/>")
    writeFile(tmp, "zh/index.html", "<p/>")

    generateSitemap(tmp)

    const xml = readFileSync(join(tmp, "sitemap.xml"), "utf-8")
    expect(xml).toContain('hreflang="en" href="https://qyearsley.github.io/"')
    expect(xml).toContain('hreflang="zh" href="https://qyearsley.github.io/zh/"')
  })

  test("emits a plain entry (no alternates) when no /zh/ counterpart exists", () => {
    writeFile(tmp, "private.html", "<p/>")

    generateSitemap(tmp)

    const xml = readFileSync(join(tmp, "sitemap.xml"), "utf-8")
    expect(xml).toContain("<loc>https://qyearsley.github.io/private.html</loc>")
    expect(xml).not.toMatch(/hreflang/)
  })

  test("excludes /404.html, which should not be indexed", () => {
    writeFile(tmp, "index.html", "<p/>")
    writeFile(tmp, "404.html", "<p/>")

    generateSitemap(tmp)

    const xml = readFileSync(join(tmp, "sitemap.xml"), "utf-8")
    expect(xml).not.toContain("404.html")
  })

  test("urls are sorted alphabetically", () => {
    writeFile(tmp, "z.html", "<p/>")
    writeFile(tmp, "a.html", "<p/>")
    writeFile(tmp, "m.html", "<p/>")

    generateSitemap(tmp)

    const xml = readFileSync(join(tmp, "sitemap.xml"), "utf-8")
    const indexA = xml.indexOf("/a.html")
    const indexM = xml.indexOf("/m.html")
    const indexZ = xml.indexOf("/z.html")
    expect(indexA).toBeLessThan(indexM)
    expect(indexM).toBeLessThan(indexZ)
  })
})

describe("validateLinks", () => {
  let tmp, warnSpy, logSpy

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-validate-"))
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {})
    logSpy = jest.spyOn(console, "log").mockImplementation(() => {})
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
    warnSpy.mockRestore()
    logSpy.mockRestore()
  })

  test("returns 0 broken links when all are valid", () => {
    writeFile(tmp, "index.html", '<a href="/about.html">About</a>')
    writeFile(tmp, "about.html", "<p>About</p>")

    const broken = validateLinks(tmp)

    expect(broken).toBe(0)
    expect(warnSpy).not.toHaveBeenCalled()
  })

  test("treats /dir/ as valid when /dir/index.html exists", () => {
    writeFile(tmp, "index.html", '<a href="/games/">Games</a>')
    writeFile(tmp, "games/index.html", "<p/>")

    expect(validateLinks(tmp)).toBe(0)
  })

  test("flags links to non-existent files", () => {
    writeFile(tmp, "index.html", '<a href="/missing.html">X</a>')

    const broken = validateLinks(tmp)

    expect(broken).toBe(1)
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("/missing.html"))
  })

  test("counts multiple broken links across files", () => {
    writeFile(tmp, "a.html", '<a href="/x">X</a><a href="/y">Y</a>')
    writeFile(tmp, "b.html", '<a href="/z">Z</a>')

    expect(validateLinks(tmp)).toBe(3)
  })

  test("treats non-HTML assets as valid when they exist on disk", () => {
    writeFile(tmp, "index.html", '<link href="/style.css" rel="stylesheet" />')
    writeFile(tmp, "style.css", "body{}")

    expect(validateLinks(tmp)).toBe(0)
  })

  test("ignores fragment-only and external links", () => {
    writeFile(
      tmp,
      "index.html",
      '<a href="#top">Top</a><a href="https://example.com">Ext</a><a href="mailto:a@b.c">Mail</a>',
    )

    expect(validateLinks(tmp)).toBe(0)
  })

  test("ignores protocol-relative and data URLs", () => {
    writeFile(
      tmp,
      "index.html",
      '<a href="//example.com/x">Ext</a><img src="data:image/gif;base64,R0lGOD" alt="" />',
    )

    expect(validateLinks(tmp)).toBe(0)
  })

  test("flags a broken src, not just a broken href", () => {
    writeFile(tmp, "index.html", '<script src="/shared/typo.js"></script>')

    expect(validateLinks(tmp)).toBe(1)
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("/shared/typo.js"))
  })

  test("resolves relative links against the page they appear on", () => {
    writeFile(tmp, "games/index.html", '<a href="life-garden/">Play</a>')
    writeFile(tmp, "games/life-garden/index.html", '<script src="js/game.js"></script>')
    writeFile(tmp, "games/life-garden/js/game.js", "export {}")

    expect(validateLinks(tmp)).toBe(0)
  })

  test("flags a broken relative link", () => {
    writeFile(tmp, "games/index.html", '<a href="life-gardan/">Play</a>')
    writeFile(tmp, "games/life-garden/index.html", "<p/>")

    expect(validateLinks(tmp)).toBe(1)
  })

  test("resolves parent-directory links", () => {
    writeFile(tmp, "games/life-garden/index.html", '<link href="../../css/style.css" rel="s" />')
    writeFile(tmp, "css/style.css", "body{}")

    expect(validateLinks(tmp)).toBe(0)
  })

  test("ignores a data- or namespaced attribute that ends in href or src", () => {
    writeFile(tmp, "index.html", '<div data-src="/lazy.png" xlink:href="/icon.svg"></div>')

    expect(validateLinks(tmp)).toBe(0)
  })

  test("ignores a query string and a fragment on an internal link", () => {
    writeFile(tmp, "index.html", '<a href="/about.html?x=1#top">About</a>')
    writeFile(tmp, "about.html", "<p/>")

    expect(validateLinks(tmp)).toBe(0)
  })

  test("flags a JS file's relative import that resolves to nothing", () => {
    writeFile(tmp, "index.html", "<p/>")
    writeFile(tmp, "js/game.js", 'import { X } from "./missing.js"')

    const broken = validateLinks(tmp)

    expect(broken).toBe(1)
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("./missing.js"))
  })

  test("passes a JS file's relative import that resolves to a real file", () => {
    writeFile(tmp, "index.html", "<p/>")
    writeFile(tmp, "js/game.js", 'import { X } from "./helper.js"')
    writeFile(tmp, "js/helper.js", "export const X = 1")

    expect(validateLinks(tmp)).toBe(0)
  })

  test("ignores the ?v= query on an already-versioned import", () => {
    writeFile(tmp, "index.html", "<p/>")
    writeFile(tmp, "js/game.js", 'import { X } from "./helper.js?v=abc123"')
    writeFile(tmp, "js/helper.js", "export const X = 1")

    expect(validateLinks(tmp)).toBe(0)
  })

  test("does not flag a JSDoc type-import as a broken import", () => {
    writeFile(tmp, "index.html", "<p/>")
    writeFile(tmp, "js/game.js", "/** @param {import('./missing.js').Thing} x */\nexport {}")

    expect(validateLinks(tmp)).toBe(0)
  })
})

describe("computeBuildId", () => {
  let tmp

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-id-"))
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("is deterministic for the same sources", () => {
    writeFile(tmp, "js/a.js", "export const A = 1")
    writeFile(tmp, "js/b.js", "export const B = 2")

    expect(computeBuildId(tmp)).toBe(computeBuildId(tmp))
  })

  test("changes when a JS file's contents change", () => {
    writeFile(tmp, "js/a.js", "export const A = 1")
    const before = computeBuildId(tmp)

    writeFile(tmp, "js/a.js", "export const A = 2")
    const after = computeBuildId(tmp)

    expect(after).not.toBe(before)
  })

  test("changes when a JS file is renamed, even with identical content", () => {
    writeFile(tmp, "js/a.js", "export const A = 1")
    const before = computeBuildId(tmp)

    rmSync(join(tmp, "js/a.js"))
    writeFile(tmp, "js/renamed.js", "export const A = 1")
    const after = computeBuildId(tmp)

    expect(after).not.toBe(before)
  })

  test("is unaffected by non-JS files", () => {
    writeFile(tmp, "js/a.js", "export const A = 1")
    const before = computeBuildId(tmp)

    writeFile(tmp, "index.html", "<p>hi</p>")
    const after = computeBuildId(tmp)

    expect(after).toBe(before)
  })
})

describe("addCacheBustToHtml", () => {
  const buildId = "abc123"

  test("versions a module script src", () => {
    const html = '<script type="module" src="js/game.js"></script>'
    expect(addCacheBustToHtml(html, buildId)).toBe(
      '<script type="module" src="js/game.js?v=abc123"></script>',
    )
  })

  test("versions a classic script src", () => {
    const html = '<script src="/shared/nav.js"></script>'
    expect(addCacheBustToHtml(html, buildId)).toBe(
      '<script src="/shared/nav.js?v=abc123"></script>',
    )
  })

  test("replaces an existing query rather than appending to it", () => {
    const html = '<script type="module" src="js/game.js?v=7"></script>'
    expect(addCacheBustToHtml(html, buildId)).toBe(
      '<script type="module" src="js/game.js?v=abc123"></script>',
    )
  })

  test("leaves an external script untouched", () => {
    const html =
      '<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js" crossorigin="anonymous"></script>'
    expect(addCacheBustToHtml(html, buildId)).toBe(html)
  })

  test("leaves a protocol-relative script untouched", () => {
    const html = '<script src="//example.com/x.js"></script>'
    expect(addCacheBustToHtml(html, buildId)).toBe(html)
  })

  test("leaves a non-.js script untouched", () => {
    const html = '<script src="/data.json"></script>'
    expect(addCacheBustToHtml(html, buildId)).toBe(html)
  })

  test("versions a src split across multiple lines", () => {
    const html = '<script\n      src="js/game.js"\n      defer\n    ></script>'
    expect(addCacheBustToHtml(html, buildId)).toContain('src="js/game.js?v=abc123"')
  })

  test("gives every reference to the same buildId the same query", () => {
    const html =
      '<script src="/shared/theme.js"></script>\n<script type="module" src="js/game.js"></script>'
    const result = addCacheBustToHtml(html, buildId)
    expect(result).toContain('/shared/theme.js?v=abc123"')
    expect(result).toContain('js/game.js?v=abc123"')
  })
})

describe("rewriteJsImports", () => {
  const buildId = "abc123"

  test("versions a single-line named import", () => {
    const source = 'import { X } from "./constants.js"'
    expect(rewriteJsImports(source, buildId)).toBe('import { X } from "./constants.js?v=abc123"')
  })

  test("versions a multi-line destructured import", () => {
    const source = ["import {", "  A,", "  B,", '} from "./constants.js"'].join("\n")
    expect(rewriteJsImports(source, buildId)).toBe(
      ["import {", "  A,", "  B,", '} from "./constants.js?v=abc123"'].join("\n"),
    )
  })

  test("versions a bare side-effect import", () => {
    const source = 'import "./polyfill.js"'
    expect(rewriteJsImports(source, buildId)).toBe('import "./polyfill.js?v=abc123"')
  })

  test("versions an export ... from", () => {
    const source = 'export { X } from "./constants.js"'
    expect(rewriteJsImports(source, buildId)).toBe('export { X } from "./constants.js?v=abc123"')
  })

  test("versions a dynamic import() call", () => {
    const source = 'const mod = await import("./lazy.js")'
    expect(rewriteJsImports(source, buildId)).toBe('const mod = await import("./lazy.js?v=abc123")')
  })

  test("versions a ../ import at a different depth the same as a ./ import", () => {
    const a = rewriteJsImports('import { X } from "../../shared/StorageManager.js"', buildId)
    const b = rewriteJsImports('import { X } from "../shared/StorageManager.js"', buildId)
    expect(a).toBe('import { X } from "../../shared/StorageManager.js?v=abc123"')
    expect(b).toBe('import { X } from "../shared/StorageManager.js?v=abc123"')
  })

  test("leaves a bare (non-relative) specifier untouched", () => {
    const source = 'import { marked } from "marked"'
    expect(rewriteJsImports(source, buildId)).toBe(source)
  })

  test("does not touch a JSDoc type-import inside a block comment", () => {
    const source =
      "/**\n * @param {import('./Species.js').SpeciesRegistry} registry\n */\nexport {}"
    expect(rewriteJsImports(source, buildId)).toBe(source)
  })

  test("does not touch a JSDoc type-import with a generic wrapper", () => {
    const source =
      "/**\n * @param {Object<string, import('./MasteryModel.js').MasteryRecord>} records\n */\nexport {}"
    expect(rewriteJsImports(source, buildId)).toBe(source)
  })

  test("does not touch a comment that spells out an import as prose", () => {
    const source =
      ' * - Game code imports THIS class (`import { StorageManager } from "./storage.js"`),\n * never the base class.'
    expect(rewriteJsImports(source, buildId)).toBe(source)
  })

  test("does not touch a real import/export statement's own text", () => {
    // Sanity check the fixture above isn't accidentally passing because
    // nothing in it looks like an import at all.
    const commentSource =
      ' * - Game code imports THIS class (`import { StorageManager } from "./storage.js"`),'
    const codeSource = 'import { StorageManager } from "./storage.js"'
    expect(rewriteJsImports(commentSource, buildId)).toBe(commentSource)
    expect(rewriteJsImports(codeSource, buildId)).toBe(
      'import { StorageManager } from "./storage.js?v=abc123"',
    )
  })

  test("does not rewrite past an unrelated statement without a matching from", () => {
    const source = ["export function foo() {}", "", 'import { X } from "./real.js"'].join("\n")
    expect(rewriteJsImports(source, buildId)).toBe(
      ["export function foo() {}", "", 'import { X } from "./real.js?v=abc123"'].join("\n"),
    )
  })
})

describe("findRelativeImportSpecifiers", () => {
  test("collects static, bare, and dynamic import specifiers", () => {
    const source = [
      'import { A } from "./a.js"',
      'import "./b.js"',
      'export { C } from "./c.js"',
      'const d = await import("./d.js")',
    ].join("\n")
    expect(findRelativeImportSpecifiers(source).sort()).toEqual(
      ["./a.js", "./b.js", "./c.js", "./d.js"].sort(),
    )
  })

  test("ignores a JSDoc type-import", () => {
    const source = "/** @param {import('./missing.js').Thing} x */\nexport {}"
    expect(findRelativeImportSpecifiers(source)).toEqual([])
  })

  test("ignores a bare (non-relative) specifier", () => {
    const source = 'import { marked } from "marked"'
    expect(findRelativeImportSpecifiers(source)).toEqual([])
  })
})

describe("applyCacheBusting", () => {
  let tmp

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-cachebust-"))
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("versions HTML script tags and JS import specifiers with the same id", () => {
    writeFile(tmp, "index.html", '<script type="module" src="js/game.js"></script>')
    writeFile(tmp, "js/game.js", 'import { X } from "./helper.js"\nexport { X }')
    writeFile(tmp, "js/helper.js", "export const X = 1")

    const buildId = computeBuildId(tmp)
    const { htmlCount, jsCount } = applyCacheBusting(tmp, buildId)

    expect(htmlCount).toBe(1)
    expect(jsCount).toBe(1)
    expect(readFileSync(join(tmp, "index.html"), "utf-8")).toContain(`js/game.js?v=${buildId}`)
    expect(readFileSync(join(tmp, "js/game.js"), "utf-8")).toContain(`./helper.js?v=${buildId}`)
  })

  test("does not rewrite a file with nothing to version", () => {
    writeFile(tmp, "index.html", "<p>no scripts here</p>")
    writeFile(tmp, "js/standalone.js", "export const X = 1")

    const { htmlCount, jsCount } = applyCacheBusting(tmp, computeBuildId(tmp))

    expect(htmlCount).toBe(0)
    expect(jsCount).toBe(0)
  })
})

describe("injectTranslatedPaths", () => {
  let tmp

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-inject-"))
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("injects __translatedPaths script before nav.js script tag", () => {
    writeFile(
      tmp,
      "index.html",
      '<html><head><script src="/shared/nav.js"></script></head><body/></html>',
    )

    const count = injectTranslatedPaths(tmp)
    const html = readFileSync(join(tmp, "index.html"), "utf-8")

    expect(count).toBe(1)
    expect(html).toContain("window.__translatedPaths=")
    const injectedAt = html.indexOf("window.__translatedPaths")
    const navAt = html.indexOf('<script src="/shared/nav.js">')
    expect(injectedAt).toBeLessThan(navAt)
  })

  test("the injected paths array contains all known TRANSLATED_URLS", () => {
    writeFile(tmp, "index.html", '<script src="/shared/nav.js"></script>')

    injectTranslatedPaths(tmp)
    const html = readFileSync(join(tmp, "index.html"), "utf-8")
    const match = html.match(/window\.__translatedPaths=(\[[^\]]*\])/)

    expect(match).not.toBeNull()
    const paths = JSON.parse(match[1])
    for (const url of TRANSLATED_URLS) {
      expect(paths).toContain(url)
    }
  })

  test("tolerates extra attributes and whitespace in the nav.js script tag", () => {
    writeFile(
      tmp,
      "page.html",
      '<script defer  src="/shared/nav.js"  type="text/javascript"></script>',
    )

    const count = injectTranslatedPaths(tmp)
    const html = readFileSync(join(tmp, "page.html"), "utf-8")

    expect(count).toBe(1)
    expect(html).toContain("window.__translatedPaths=")
    // Original tag (with attributes intact) is still present
    expect(html).toContain('<script defer  src="/shared/nav.js"  type="text/javascript">')
  })

  test("only modifies files that reference nav.js", () => {
    writeFile(tmp, "with-nav.html", '<script src="/shared/nav.js"></script>')
    writeFile(tmp, "no-nav.html", "<p>plain</p>")
    const before = readFileSync(join(tmp, "no-nav.html"), "utf-8")

    const count = injectTranslatedPaths(tmp)

    expect(count).toBe(1)
    expect(readFileSync(join(tmp, "no-nav.html"), "utf-8")).toBe(before)
  })

  test("warns and returns 0 when no file references nav.js", () => {
    writeFile(tmp, "page.html", "<p>plain</p>")
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {})

    expect(injectTranslatedPaths(tmp)).toBe(0)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("no files reference nav.js"))
    warn.mockRestore()
  })
})

describe("discoverTranslatablePages", () => {
  let tmp

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-discover-"))
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("returns the html path corresponding to each .zh.json", () => {
    writeFile(tmp, "index.zh.json", "{}")
    writeFile(tmp, "games/index.zh.json", "{}")
    writeFile(tmp, "javascript/coin-flipper.zh.json", "{}")

    expect(discoverTranslatablePages(tmp)).toEqual([
      "games/index.html",
      "index.html",
      "javascript/coin-flipper.html",
    ])
  })

  test("does not pick up zh-common.json (different naming)", () => {
    writeFile(tmp, "zh-common.json", "{}")
    writeFile(tmp, "page.zh.json", "{}")

    expect(discoverTranslatablePages(tmp)).toEqual(["page.html"])
  })

  test("skips dev-only directories (node_modules, dist, docs, coverage, __tests__)", () => {
    writeFile(tmp, "node_modules/foo/x.zh.json", "{}")
    writeFile(tmp, "dist/old.zh.json", "{}")
    writeFile(tmp, "docs/x.zh.json", "{}")
    writeFile(tmp, "coverage/x.zh.json", "{}")
    writeFile(tmp, "__tests__/x.zh.json", "{}")
    writeFile(tmp, "real.zh.json", "{}")

    expect(discoverTranslatablePages(tmp)).toEqual(["real.html"])
  })

  test("ignores dotfiles and dotdirs", () => {
    writeFile(tmp, ".hidden.zh.json", "{}")
    writeFile(tmp, ".cache/x.zh.json", "{}")
    writeFile(tmp, "real.zh.json", "{}")

    expect(discoverTranslatablePages(tmp)).toEqual(["real.html"])
  })

  test("returns sorted output (deterministic)", () => {
    writeFile(tmp, "z.zh.json", "{}")
    writeFile(tmp, "a.zh.json", "{}")
    writeFile(tmp, "m.zh.json", "{}")

    expect(discoverTranslatablePages(tmp)).toEqual(["a.html", "m.html", "z.html"])
  })

  test("returns empty array when no .zh.json files exist", () => {
    writeFile(tmp, "page.html", "<p/>")
    expect(discoverTranslatablePages(tmp)).toEqual([])
  })
})

describe("discoverToolPages", () => {
  let tmp

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-tools-"))
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("excludes each section's own index.html", () => {
    writeFile(tmp, "games/index.html", "<title>Games - Quinten Yearsley</title>")
    writeFile(tmp, "javascript/index.html", "<title>Experiments - Quinten Yearsley</title>")
    writeFile(tmp, "chinese/index.html", "<title>Chinese Language Notes - Quinten Yearsley</title>")

    expect(discoverToolPages(tmp)).toEqual([])
  })

  test("reports a flat page at its filename", () => {
    writeFile(tmp, "javascript/coin-flipper.html", "<title>Coin Flipper - Quinten Yearsley</title>")

    const pages = discoverToolPages(tmp)

    expect(pages).toEqual([
      { path: "/javascript/coin-flipper.html", title: "Coin Flipper", zhTitle: null, zh: false },
    ])
  })

  test("collapses a directory-style page to its directory URL", () => {
    writeFile(tmp, "games/seasons/index.html", "<title>Seasons - Quinten Yearsley</title>")

    const pages = discoverToolPages(tmp)

    expect(pages).toEqual([{ path: "/games/seasons/", title: "Seasons", zhTitle: null, zh: false }])
  })

  test("strips the site-name suffix from the title", () => {
    writeFile(tmp, "javascript/coin-flipper.html", "<title>Coin Flipper - Quinten Yearsley</title>")

    expect(discoverToolPages(tmp)[0].title).toBe("Coin Flipper")
  })

  test("reports zh: true and a stripped zhTitle when a .zh.json sits alongside the page", () => {
    writeFile(
      tmp,
      "chinese/tone-table.html",
      "<title>Pinyin Tone Tables - Quinten Yearsley</title>",
    )
    writeFile(
      tmp,
      "chinese/tone-table.zh.json",
      JSON.stringify({ _title: "拼音声调表 - Quinten Yearsley" }),
    )

    const pages = discoverToolPages(tmp)

    expect(pages).toEqual([
      {
        path: "/chinese/tone-table.html",
        title: "Pinyin Tone Tables",
        zhTitle: "拼音声调表",
        zh: true,
      },
    ])
  })

  test("reports zh: false and zhTitle: null when no .zh.json exists", () => {
    writeFile(tmp, "chinese/homophones.html", "<title>Homophones - Quinten Yearsley</title>")

    expect(discoverToolPages(tmp)[0]).toEqual(expect.objectContaining({ zh: false, zhTitle: null }))
  })

  test("excludes games/shared/, which holds code shared between games", () => {
    writeFile(tmp, "games/shared/BaseGameUI.js", "export {}")
    writeFile(tmp, "games/shared/__tests__/BaseGameUI.test.js", "// test")

    expect(discoverToolPages(tmp)).toEqual([])
  })

  test("skips dev-only directories nested under a game (__tests__, etc.)", () => {
    writeFile(tmp, "games/seasons/index.html", "<title>Seasons - Quinten Yearsley</title>")
    writeFile(tmp, "games/seasons/__tests__/fixture.html", "<title>Fixture</title>")

    const pages = discoverToolPages(tmp)

    expect(pages).toEqual([{ path: "/games/seasons/", title: "Seasons", zhTitle: null, zh: false }])
  })

  test("ignores sections outside games/, javascript/, and chinese/", () => {
    writeFile(tmp, "contact/index.html", "<title>Contact - Quinten Yearsley</title>")
    writeFile(tmp, "resume/index.html", "<title>Resume - Quinten Yearsley</title>")
    writeFile(
      tmp,
      "colophon/index.html",
      "<title>How This Site Is Built - Quinten Yearsley</title>",
    )

    expect(discoverToolPages(tmp)).toEqual([])
  })

  test("sorts the result by path", () => {
    writeFile(tmp, "javascript/truth-tables.html", "<title>Truth Tables - Quinten Yearsley</title>")
    writeFile(tmp, "chinese/syllabary.html", "<title>Syllabary - Quinten Yearsley</title>")
    writeFile(tmp, "games/turing-tape/index.html", "<title>Turing Tape - Quinten Yearsley</title>")

    const paths = discoverToolPages(tmp).map((p) => p.path)

    expect(paths).toEqual([
      "/chinese/syllabary.html",
      "/games/turing-tape/",
      "/javascript/truth-tables.html",
    ])
  })

  test("falls back to the path when a page has no <title>", () => {
    writeFile(tmp, "javascript/untitled.html", "<p>no title here</p>")

    expect(discoverToolPages(tmp)[0].title).toBe("/javascript/untitled.html")
  })
})

describe("generatePagesRegistry", () => {
  let tmp, src, dist

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "build-registry-"))
    src = join(tmp, "src")
    dist = join(tmp, "dist")
    mkdirSync(dist, { recursive: true })
  })

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true })
  })

  test("writes dist/pages.json with the discovered pages", () => {
    writeFile(src, "javascript/coin-flipper.html", "<title>Coin Flipper - Quinten Yearsley</title>")

    const pages = generatePagesRegistry(dist, src)

    const written = JSON.parse(readFileSync(join(dist, "pages.json"), "utf-8"))
    expect(written).toEqual(pages)
    expect(written).toEqual([
      { path: "/javascript/coin-flipper.html", title: "Coin Flipper", zhTitle: null, zh: false },
    ])
  })
})

describe("TRANSLATABLE_PAGES integrity", () => {
  test("entries are unique", () => {
    const set = new Set(TRANSLATABLE_PAGES)
    expect(set.size).toBe(TRANSLATABLE_PAGES.length)
  })

  test("every entry has a corresponding .zh.json source file", () => {
    const missing = TRANSLATABLE_PAGES.filter(
      (page) => !existsSync(join(process.cwd(), page.replace(/\.html$/, ".zh.json"))),
    )
    expect(missing).toEqual([])
  })
})
