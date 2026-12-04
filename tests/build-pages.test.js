const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildPages } = require("../scripts/build-pages.cjs");

test("Pages build stamps the revision and copies unchanged assets under versioned URLs", t => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "chicken-pages-"));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  const revision = "1234567890abcdef1234567890abcdef12345678";
  buildPages({ output, revision });
  const html = fs.readFileSync(path.join(output, "index.html"), "utf8");
  assert.ok(html.includes('<span id="build-version" title="' + revision + '">1234567890ab</span>'));
  for (const asset of ["styles.css", "game-core.js", "persistence.js", "game.js"]) {
    assert.ok(html.includes('="1234567890ab/' + asset + '"'));
    assert.deepEqual(fs.readFileSync(path.join(output, "1234567890ab", asset)), fs.readFileSync(path.join(__dirname, "..", asset)));
  }
  assert.deepEqual(fs.readFileSync(path.join(output, "CNAME")), fs.readFileSync(path.join(__dirname, "..", "CNAME")));
  assert.ok(fs.existsSync(path.join(output, ".nojekyll")));
  assert.equal(fs.existsSync(path.join(output, "game.js")), false);
  const next = "abcdef1234567890abcdef1234567890abcdef12";
  buildPages({ output, revision: next });
  assert.ok(fs.readFileSync(path.join(output, "index.html"), "utf8").includes('="abcdef123456/game.js"'));
  assert.throws(() => buildPages({ output, revision: "invalid" }));
});
