import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { analyze, plan, apply, mergeSettings, buildRules, parseArgs } from "./codimersa-ia.mjs";

const CLI = fileURLToPath(new URL("./codimersa-ia.mjs", import.meta.url));
const repo = (files = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "cia-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), typeof content === "string" ? content : JSON.stringify(content));
  }
  return dir;
};
const run = (args, cwd) => execFileSync("node", [CLI, ...args], { cwd, encoding: "utf8" });

test("analyze reads a TypeScript repo's own scripts and dependencies", () => {
  const dir = repo({
    "package.json": {
      engines: { node: ">=22" },
      scripts: { test: "vitest run", lint: "eslint .", typecheck: "tsc --noEmit", build: "next build", dev: "next dev", "test:e2e": "playwright test" },
      dependencies: { next: "^16.1.0", react: "^19.0.0", pg: "^8.0.0" },
      devDependencies: { typescript: "~5.6.0", vitest: "^4.1.0", "@playwright/test": "^1.50.0", prisma: "^6.0.0" },
    },
    "pnpm-lock.yaml": "",
    "tsconfig.json": "{}",
    "docs/adr/0001.md": "x",
    ".github/workflows/ci.yml": "x",
  });
  const a = analyze(dir);
  assert.equal(a.packageManager, "pnpm");
  assert.deepEqual(a.languages, ["TypeScript 5, Node >=22"]);
  assert.deepEqual(a.frameworks, ["Next.js 16", "React 19"]);
  assert.equal(a.commands.test, "pnpm test");
  assert.equal(a.commands.e2e, "pnpm test:e2e");
  assert.equal(a.commands.lint, "pnpm lint");
  assert.equal(a.commands.build, "pnpm typecheck && pnpm build");
  assert.equal(a.commands.run, "pnpm dev");
  assert.equal(a.testFramework, "Vitest + Playwright (e2e)");
  assert.equal(a.migrations, "Prisma Migrate");
  assert.equal(a.database, "PostgreSQL");
  assert.equal(a.adrDir, "docs/adr");
  assert.deepEqual(a.ci, ["ci.yml"]);
});

test("analyze ignores npm's placeholder test script", () => {
  const a = analyze(repo({ "package.json": { scripts: { test: 'echo "Error: no test specified" && exit 1' } } }));
  assert.equal(a.commands.test, null);
  assert.equal(a.commands.install, "npm ci");
});

test("analyze reads a Python repo managed with uv", () => {
  const a = analyze(repo({ "pyproject.toml": 'requires-python = ">=3.12"\ndependencies = ["fastapi", "asyncpg"]\n[dependency-groups]\ndev = ["pytest", "ruff", "mypy"]', "uv.lock": "", "alembic.ini": "" }));
  assert.deepEqual(a.languages, ["Python >=3.12"]);
  assert.deepEqual(a.frameworks, ["FastAPI"]);
  assert.equal(a.commands.test, "uv run pytest");
  assert.equal(a.commands.install, "uv sync");
  assert.equal(a.migrations, "Alembic");
  assert.equal(a.database, "PostgreSQL");
});

test("analyze reports nothing it can't see in an empty folder", () => {
  const a = analyze(repo());
  assert.deepEqual(a.languages, []);
  assert.equal(a.commands.test, null);
  assert.equal(a.existing.isGitRepo, false);
  assert.equal(a.repository, "");
});

test("mergeSettings keeps what the repo already had", () => {
  const s = mergeSettings({ permissions: { allow: ["Bash(npm test)"] }, enabledPlugins: { "other@x": true }, extraKnownMarketplaces: { codimersa: { source: { source: "directory", path: "/local" } } } }, "spec-kit");
  assert.deepEqual(s.permissions, { allow: ["Bash(npm test)"] });
  assert.equal(s.enabledPlugins["other@x"], true);
  assert.equal(s.enabledPlugins["ai-flow@codimersa"], true);
  assert.equal(s.enabledPlugins["superpowers@claude-plugins-official"], undefined);
  assert.equal(s.extraKnownMarketplaces.codimersa.source.path, "/local");
  assert.equal(s.extraKnownMarketplaces.bmad.source.repo, "bmad-code-org/bmad-plugins");
});

test("buildRules fills only what was detected and leaves the rest as TODO", () => {
  const template = readFileSync(new URL("../plugins/ai-flow/references/engineering-rules-template.md", import.meta.url), "utf8");
  const a = analyze(repo({ "package.json": { scripts: { test: "jest" }, devDependencies: { jest: "^29.0.0" } } }));
  const out = buildRules(template, a, "2026-12-01");
  assert.match(out, /\| Unit tests \| `npm test` \|/);
  assert.match(out, /- Test framework and location: Jest\./);
  assert.match(out, /\| Database \| TODO \|/);
  assert.match(out, /- Migration tool: TODO\./);
  assert.match(out, /filled in by `codimersa-ia adopt` on 2026-12-01/);
  assert.equal(buildRules(template, analyze(repo()), "2026-12-01"), template);
});

test("plan never overwrites the team's files, but merges settings and .gitignore", () => {
  const dir = repo({ "docs/flow/engineering-rules.md": "ours", ".claude/settings.json": { model: "x" }, ".gitignore": "node_modules" });
  const items = plan(dir, analyze(dir), { devTool: "superpowers" });
  const by = Object.fromEntries(items.map((i) => [i.path, i]));
  assert.equal(by["docs/flow/engineering-rules.md"].action, "skip");
  assert.equal(by[".claude/settings.json"].action, "update");
  assert.equal(JSON.parse(by[".claude/settings.json"].content).model, "x");
  assert.equal(by[".gitignore"].content, "node_modules\n.claude/ai-flow.local.json\n.claude/settings.local.json\n_bmad-output/\ngraphify-out/\ndocs/superpowers/\n.superpowers/\n.ai-flow/\n");
  assert.equal(by[".graphifyignore"].content, "_bmad/\n_bmad-output/\n");
  apply(dir, items);
  assert.equal(readFileSync(join(dir, "docs/flow/engineering-rules.md"), "utf8"), "ours");
  assert.ok(plan(dir, analyze(dir), { devTool: "superpowers" }).every((i) => i.action === "skip"), "a second run changes nothing");
});

test("the config leaves the board's states for /ai-flow:setup", () => {
  const dir = repo();
  const cfg = JSON.parse(plan(dir, analyze(dir), { devTool: "spec-kit", project: "Transformación Codimersa" }).find((i) => i.path === ".claude/ai-flow.json").content);
  assert.equal(cfg.project, "Transformación Codimersa");
  assert.equal(cfg.devTool, "spec-kit");
  assert.deepEqual(cfg.states, {});
  assert.equal(cfg.wiki.name, "");
  assert.equal(cfg.testCommand, analyze(dir).commands.test || "");
});

test("parseArgs separates commands, value flags and switches", () => {
  const a = parseArgs(["new", "pagos", "--project", "Setup", "--github", "--dev-tool=spec-kit"]);
  assert.deepEqual(a._, ["new", "pagos"]);
  assert.deepEqual(a.flags, { project: "Setup", github: true, "dev-tool": "spec-kit" });
});

test("adopt --dry-run writes nothing", () => {
  const dir = repo({ "go.mod": "module x\n\ngo 1.23\n" });
  const out = run(["adopt", dir, "--dry-run"]);
  assert.match(out, /go test \.\/\.\.\./);
  assert.match(out, /no se escribió nada/);
  assert.equal(existsSync(join(dir, ".claude")), false);
});

test("new creates a committed repo with the flow's files and refuses to reuse a folder", () => {
  const parent = repo();
  const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@codimersa.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@codimersa.com" };
  const out = execFileSync("node", [CLI, "new", "servicio-pagos", "--dir", parent], { encoding: "utf8", env });
  const dir = join(parent, "servicio-pagos");
  assert.match(out, /Primer commit hecho/);
  for (const f of [".claude/ai-flow.json", ".claude/settings.json", "docs/flow/story-contract.md", "docs/flow/engineering-rules.md", ".github/workflows/ai-flow-checks.yml", "README.md"]) assert.ok(existsSync(join(dir, f)), f);
  assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: dir, encoding: "utf8" }), "");
  assert.throws(() => execFileSync("node", [CLI, "new", "servicio-pagos", "--dir", parent], { encoding: "utf8", env, stdio: "pipe" }), /Ya existe/);
  assert.throws(() => execFileSync("node", [CLI, "new", "Mal Nombre"], { encoding: "utf8", stdio: "pipe" }), /minúsculas/);
});
