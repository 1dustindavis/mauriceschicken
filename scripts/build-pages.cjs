const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const assets = ["styles.css", "game-core.js", "persistence.js", "game.js"];

function buildPages({ source = root, output = path.join(root, "dist"), revision } = {}) {
  if (!/^[a-f0-9]{40}$/i.test(revision || "")) throw new Error("Expected a full Git commit SHA");
  const short = revision.slice(0, 12);
  const html = fs.readFileSync(path.join(source, "index.html"), "utf8");
  let built = html;
  for (const asset of assets) {
    const attribute = asset.endsWith(".css") ? "href" : "src";
    const original = attribute + '="' + asset + '"';
    const versioned = attribute + '="' + short + "/" + asset + '"';
    if (built.split(original).length !== 2) throw new Error("Missing or duplicate asset: " + asset);
    built = built.replace(original, versioned);
  }
  const marker = '<span id="build-version">development</span>';
  if (built.split(marker).length !== 2) throw new Error("Missing or duplicate version marker");
  built = built.replace(marker, '<span id="build-version" title="' + revision + '">' + short + '</span>');
  fs.mkdirSync(path.join(output, short), { recursive: true });
  for (const asset of assets) fs.copyFileSync(path.join(source, asset), path.join(output, short, asset));
  fs.copyFileSync(path.join(source, "CNAME"), path.join(output, "CNAME"));
  fs.writeFileSync(path.join(output, ".nojekyll"), "");
  fs.writeFileSync(path.join(output, "index.html"), built);
}

if (require.main === module) {
  const revision = process.env.GITHUB_SHA || execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  const output = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, "dist");
  buildPages({ output, revision });
}

module.exports = { buildPages };
