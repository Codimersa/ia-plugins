#!/usr/bin/env node
// codimersa-ia: set up a repo for the ai-flow plugin, without opening Claude Code.
//
//   codimersa-ia new <name>      create a new repo that is ready for the flow
//   codimersa-ia adopt [path]    analyze an existing repo and add the flow to it
//
// No dependencies. Templates come from plugins/ai-flow/references, so the CLI and the plugin
// never drift apart. It never overwrites a file that already exists unless --force is given.
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, realpathSync } from "node:fs";
import { join, dirname, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url));
const REFS = join(HERE, "..", "plugins", "ai-flow", "references");
const MARKETPLACE_REPO = "Codimersa/ia-plugins";

// ---------- small helpers ----------
const read = (p) => readFileSync(p, "utf8");
const has = (dir, ...parts) => existsSync(join(dir, ...parts));
const readJson = (p) => {
  try {
    return JSON.parse(read(p));
  } catch {
    return null;
  }
};
const sh = (cmd, args, cwd) => {
  try {
    return execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
};
const listFiles = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

export function parseArgs(argv) {
  const out = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) {
      out._.push(a);
      continue;
    }
    const [key, inline] = a.slice(2).split("=", 2);
    const next = argv[i + 1];
    if (inline !== undefined) out.flags[key] = inline;
    else if (next !== undefined && !next.startsWith("--") && VALUE_FLAGS.has(key)) {
      out.flags[key] = next;
      i++;
    } else out.flags[key] = true;
  }
  return out;
}
const VALUE_FLAGS = new Set(["project", "dev-tool", "org", "dir"]);

// ---------- analysis ----------
// Reads the repo's own files and returns what it can tell for sure. Unknown stays null:
// the engineering rules keep a TODO there for the team.
export function analyze(dir) {
  const r = {
    languages: [],
    frameworks: [],
    packageManager: null,
    database: null,
    commands: { install: null, test: null, e2e: null, lint: null, build: null, run: null },
    testFramework: null,
    migrations: null,
    ci: [],
    adrDir: null,
    codeowners: false,
    baseBranch: "main",
    repository: "",
    existing: {
      aiFlowConfig: has(dir, ".claude", "ai-flow.json"),
      claudeSettings: has(dir, ".claude", "settings.json"),
      mcpAzure: false,
      bmad: has(dir, "_bmad"),
      specKit: has(dir, ".specify"),
      isGitRepo: has(dir, ".git"),
    },
  };

  // --- Node / TypeScript
  const pkg = readJson(join(dir, "package.json"));
  if (pkg) {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    const scripts = pkg.scripts || {};
    const pm = has(dir, "pnpm-lock.yaml") ? "pnpm" : has(dir, "yarn.lock") ? "yarn" : has(dir, "bun.lockb") || has(dir, "bun.lock") ? "bun" : "npm";
    const run = (s) => (pm === "npm" ? `npm run ${s}` : `${pm} ${s}`);
    r.packageManager = pm;
    const node = pkg.engines?.node ? `Node ${pkg.engines.node}` : "Node";
    r.languages.push(deps.typescript || has(dir, "tsconfig.json") ? `TypeScript${deps.typescript ? " " + clean(deps.typescript) : ""}, ${node}` : `JavaScript, ${node}`);
    for (const [dep, name] of [["next", "Next.js"], ["@nestjs/core", "NestJS"], ["express", "Express"], ["fastify", "Fastify"], ["react", "React"], ["vue", "Vue"], ["@angular/core", "Angular"], ["expo", "Expo"], ["react-native", "React Native"]]) {
      if (deps[dep]) r.frameworks.push(`${name} ${clean(deps[dep])}`);
    }
    r.commands.install = pm === "npm" ? "npm ci" : `${pm} install`;
    if (scripts.test && !/no test specified/.test(scripts.test)) r.commands.test = pm === "npm" ? "npm test" : `${pm} test`;
    const e2e = ["test:e2e", "e2e", "test:integration"].find((s) => scripts[s]);
    if (e2e) r.commands.e2e = run(e2e);
    const lint = ["lint", "check"].find((s) => scripts[s]);
    if (lint) r.commands.lint = run(lint);
    const build = ["typecheck", "type-check", "build"].filter((s) => scripts[s]).map(run);
    if (build.length) r.commands.build = build.join(" && ");
    const dev = ["dev", "start"].find((s) => scripts[s]);
    if (dev) r.commands.run = run(dev);
    r.testFramework = deps.vitest ? "Vitest" : deps.jest ? "Jest" : deps.mocha ? "Mocha" : deps["@playwright/test"] ? "Playwright" : null;
    if (deps["@playwright/test"] && r.testFramework !== "Playwright") r.testFramework += " + Playwright (e2e)";
    r.migrations = deps.prisma || deps["@prisma/client"] ? "Prisma Migrate" : deps["drizzle-kit"] ? "Drizzle Kit" : deps.typeorm ? "TypeORM migrations" : deps.knex ? "Knex migrations" : deps.sequelize ? "Sequelize migrations" : null;
    r.database = deps.pg ? "PostgreSQL" : deps.mysql2 ? "MySQL" : deps.mongodb || deps.mongoose ? "MongoDB" : deps["better-sqlite3"] ? "SQLite" : null;
  }

  // --- Python
  const pyproject = has(dir, "pyproject.toml") ? read(join(dir, "pyproject.toml")) : "";
  const reqs = has(dir, "requirements.txt") ? read(join(dir, "requirements.txt")) : "";
  if (pyproject || reqs) {
    const text = (pyproject + "\n" + reqs).toLowerCase();
    const pm = has(dir, "uv.lock") ? "uv" : has(dir, "poetry.lock") ? "Poetry" : "pip";
    const pre = pm === "uv" ? "uv run " : pm === "Poetry" ? "poetry run " : "";
    r.packageManager ??= pm;
    const ver = pyproject.match(/requires-python\s*=\s*"([^"]+)"/)?.[1];
    r.languages.push(`Python${ver ? " " + ver : ""}`);
    for (const [dep, name] of [["django", "Django"], ["fastapi", "FastAPI"], ["flask", "Flask"]]) if (text.includes(dep)) r.frameworks.push(name);
    r.commands.install ??= pm === "uv" ? "uv sync" : pm === "Poetry" ? "poetry install" : "pip install -r requirements.txt";
    if (text.includes("pytest")) {
      r.commands.test ??= `${pre}pytest`;
      r.testFramework ??= "pytest";
    }
    if (text.includes("ruff")) r.commands.lint ??= `${pre}ruff check . && ${pre}ruff format --check .`;
    if (text.includes("mypy")) r.commands.build ??= `${pre}mypy .`;
    if (has(dir, "manage.py")) r.commands.run ??= `${pre}python manage.py runserver`;
    r.migrations ??= has(dir, "alembic.ini") || has(dir, "alembic") ? "Alembic" : has(dir, "manage.py") ? "Django migrations" : null;
    r.database ??= text.includes("psycopg") || text.includes("asyncpg") ? "PostgreSQL" : null;
  }

  // --- Go, Rust, .NET, Java, Ruby
  if (has(dir, "go.mod")) {
    r.languages.push(`Go ${read(join(dir, "go.mod")).match(/^go\s+(\S+)/m)?.[1] ?? ""}`.trim());
    r.packageManager ??= "Go modules";
    r.commands.install ??= "go mod download";
    r.commands.test ??= "go test ./...";
    r.commands.lint ??= "go vet ./...";
    r.commands.build ??= "go build ./...";
    r.testFramework ??= "go test";
  }
  if (has(dir, "Cargo.toml")) {
    r.languages.push("Rust");
    r.packageManager ??= "Cargo";
    r.commands.test ??= "cargo test";
    r.commands.lint ??= "cargo clippy -- -D warnings && cargo fmt --check";
    r.commands.build ??= "cargo build";
    r.testFramework ??= "cargo test";
  }
  const top = listFiles(dir);
  if (top.some((f) => f.endsWith(".sln") || f.endsWith(".csproj"))) {
    r.languages.push("C# / .NET");
    r.packageManager ??= "NuGet";
    r.commands.install ??= "dotnet restore";
    r.commands.test ??= "dotnet test";
    r.commands.build ??= "dotnet build";
    r.commands.lint ??= "dotnet format --verify-no-changes";
  }
  if (has(dir, "pom.xml")) {
    r.languages.push("Java");
    r.packageManager ??= "Maven";
    r.commands.test ??= "mvn test";
    r.commands.build ??= "mvn package";
  } else if (has(dir, "build.gradle") || has(dir, "build.gradle.kts")) {
    r.languages.push("Java / Kotlin");
    r.packageManager ??= "Gradle";
    r.commands.test ??= "./gradlew test";
    r.commands.build ??= "./gradlew build";
  }
  if (has(dir, "Gemfile")) {
    const gem = read(join(dir, "Gemfile"));
    r.languages.push("Ruby");
    r.packageManager ??= "Bundler";
    r.commands.install ??= "bundle install";
    if (gem.includes("rails")) r.frameworks.push("Rails");
    if (gem.includes("rspec")) {
      r.commands.test ??= "bundle exec rspec";
      r.testFramework ??= "RSpec";
    }
    if (has(dir, "db", "migrate")) r.migrations ??= "Rails migrations";
  }

  // --- Repo conventions
  r.ci = listFiles(join(dir, ".github", "workflows")).filter((f) => /\.ya?ml$/.test(f));
  r.adrDir = ["docs/adr", "docs/adrs", "docs/decisions", "adr", "doc/adr"].find((p) => has(dir, p)) ?? null;
  r.codeowners = has(dir, "CODEOWNERS") || has(dir, ".github", "CODEOWNERS") || has(dir, "docs", "CODEOWNERS");
  const mcp = readJson(join(dir, ".mcp.json"));
  r.existing.mcpAzure = !!mcp && JSON.stringify(mcp).includes("@azure-devops/mcp");

  // --- Git
  if (r.existing.isGitRepo) {
    const head = sh("git", ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], dir);
    r.baseBranch = head ? head.replace(/^origin\//, "") : sh("git", ["branch", "--show-current"], dir) || "main";
    const origin = sh("git", ["remote", "get-url", "origin"], dir);
    r.repository = origin?.match(/github\.com[:/](.+?)(?:\.git)?$/)?.[1] ?? "";
  }
  return r;
}
const clean = (v) => String(v).replace(/^[\^~>=<\s]+/, "").split(".")[0];

// ---------- what to write ----------
export function buildRules(template, a, today) {
  const cell = (label, value) => (text) => (value ? text.replace(new RegExp(`^\\| ${escapeRe(label)} \\|.*$`, "m"), `| ${label} | ${value} |`) : text);
  const line = (prefix, value) => (text) => (value ? text.replace(new RegExp(`^- ${escapeRe(prefix)}: TODO.*$`, "m"), `- ${prefix}: ${value}.`) : text);
  const code = (c) => (c ? "`" + c + "`" : null);
  const steps = [
    cell("Language and version", a.languages.join("; ") || null),
    cell("Framework", a.frameworks.join(", ") || null),
    cell("Database", a.database),
    cell("Package manager", a.packageManager),
    cell("How to run the app locally", code(a.commands.run)),
    cell("Install", code(a.commands.install)),
    cell("Unit tests", code(a.commands.test)),
    cell("Integration / end-to-end tests", code(a.commands.e2e)),
    cell("Lint and format", code(a.commands.lint)),
    cell("Type check / build", code(a.commands.build)),
    line("Test framework and location", a.testFramework),
    line("Migration tool", a.migrations),
  ];
  let out = steps.reduce((text, step) => step(text), template);
  if (a.adrDir) out = out.replace("ADRs live in TODO (e.g. `docs/adr/`)", `ADRs live in \`${a.adrDir}/\``);
  const filled = out !== template;
  if (filled) {
    out = out.replace(
      "# Engineering rules\n",
      `# Engineering rules\n\n<!-- Some values below were filled in by \`codimersa-ia adopt\` on ${today}, read from this repo's own files (package manifests, scripts, folders). Review each one: the tool reads what exists, it doesn't know what the team wants. Every remaining TODO is the team's to write. -->\n`,
    );
  }
  return out;
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

export function mergeSettings(existing, devTool) {
  const s = existing ? structuredClone(existing) : {};
  s.extraKnownMarketplaces = {
    ...s.extraKnownMarketplaces,
    bmad: s.extraKnownMarketplaces?.bmad ?? { source: { source: "github", repo: "bmad-code-org/bmad-plugins" } },
    codimersa: s.extraKnownMarketplaces?.codimersa ?? { source: { source: "github", repo: MARKETPLACE_REPO } },
  };
  s.enabledPlugins = { ...s.enabledPlugins, "ai-flow@codimersa": true, "bmad-core-tools@bmad": true, "bmad-method@bmad": true };
  if (devTool === "superpowers") s.enabledPlugins["superpowers@claude-plugins-official"] = true;
  return s;
}

export function buildConfig(a, { project, devTool }) {
  const c = JSON.parse(read(join(REFS, "config-example.json")));
  c.project = project || "";
  c.repository = a.repository;
  c.baseBranch = a.baseBranch;
  c.devTool = devTool;
  // The CLI can't read the board: /ai-flow:setup detects the real states, types and wiki.
  c.workItemTypes = { story: "", bug: "", task: "Task" };
  c.states = {};
  c.taskStates = {};
  c.wiki = { ...c.wiki, name: "" };
  // The guard blocks `gh pr create` until this command has passed on the current code.
  c.testCommand = a.commands.test || "";
  return c;
}

// Returns the list of planned writes: {path, content, action: "create" | "update" | "skip", why}
export function plan(dir, a, opts) {
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const items = [];
  const add = (rel, content, { merge = false } = {}) => {
    const exists = has(dir, rel);
    if (exists && !merge && !opts.force) return items.push({ path: rel, action: "skip", why: "already exists" });
    if (exists && read(join(dir, rel)) === content) return items.push({ path: rel, action: "skip", why: "already up to date" });
    items.push({ path: rel, content, action: exists ? "update" : "create" });
  };
  const json = (o) => JSON.stringify(o, null, 2) + "\n";

  add(".claude/settings.json", json(mergeSettings(readJson(join(dir, ".claude", "settings.json")), opts.devTool)), { merge: true });
  add(".claude/ai-flow.json", json(buildConfig(a, opts)));
  add("docs/flow/story-contract.md", read(join(REFS, "story-contract.md")));
  add("docs/flow/engineering-rules.md", buildRules(read(join(REFS, "engineering-rules-template.md")), a, today));
  add(".github/workflows/ai-flow-checks.yml", read(join(REFS, "ai-flow-checks.yml")));

  const ignore = has(dir, ".gitignore") ? read(join(dir, ".gitignore")) : "";
  const wanted = [".claude/ai-flow.local.json", ".claude/settings.local.json", "_bmad-output/", "graphify-out/", "docs/superpowers/", ".superpowers/", ".ai-flow/"].filter((l) => !ignore.split("\n").includes(l));
  if (wanted.length) add(".gitignore", (ignore && !ignore.endsWith("\n") ? ignore + "\n" : ignore) + wanted.join("\n") + "\n", { merge: true });

  // Keep BMAD's own scripts out of the code graph: they would bury the repo's code.
  const gignore = has(dir, ".graphifyignore") ? read(join(dir, ".graphifyignore")) : "";
  const gwanted = ["_bmad/", "_bmad-output/"].filter((l) => !gignore.split("\n").includes(l));
  if (gwanted.length) add(".graphifyignore", (gignore && !gignore.endsWith("\n") ? gignore + "\n" : gignore) + gwanted.join("\n") + "\n", { merge: true });
  return items;
}

export function apply(dir, items) {
  for (const it of items) {
    if (it.action === "skip") continue;
    mkdirSync(dirname(join(dir, it.path)), { recursive: true });
    writeFileSync(join(dir, it.path), it.content);
  }
}

// ---------- output ----------
const say = (s = "") => process.stdout.write(s + "\n");
function report(a, items, dryRun) {
  const or = (v) => v || "no detectado";
  say("Lo que encontré en el repo");
  say(`  Lenguaje:        ${or(a.languages.join("; "))}`);
  say(`  Framework:       ${or(a.frameworks.join(", "))}`);
  say(`  Paquetes:        ${or(a.packageManager)}`);
  say(`  Pruebas:         ${or(a.commands.test)}${a.testFramework ? ` (${a.testFramework})` : ""}`);
  say(`  Lint:            ${or(a.commands.lint)}`);
  say(`  Build / tipos:   ${or(a.commands.build)}`);
  say(`  Migraciones:     ${or(a.migrations)}`);
  say(`  CI en GitHub:    ${a.ci.length ? a.ci.join(", ") : "ningún workflow"}`);
  say(`  ADRs:            ${or(a.adrDir)}`);
  say(`  Rama base:       ${a.baseBranch}`);
  say(`  Repo en GitHub:  ${or(a.repository)}`);
  say();
  say(dryRun ? "Lo que haría (no se escribió nada)" : "Lo que hice");
  const label = { create: "crear   ", update: "ajustar ", skip: "dejar   " };
  for (const it of items) say(`  ${label[it.action]} ${it.path}${it.why ? `  (${translate(it.why)})` : ""}`);
}
const translate = (why) => ({ "already exists": "ya existe", "already up to date": "ya está al día" })[why] ?? why;

function warnings(a, dir) {
  const w = [];
  if (!a.existing.isGitRepo) w.push("Esta carpeta no es un repo git. Corre `git init -b main` antes de usar el flujo.");
  if (!a.repository) w.push("No hay un remoto de GitHub. Sin él no se pueden abrir PRs ni enlazarlos a Boards.");
  if (!a.commands.test) w.push("No encontré un comando de pruebas. El flujo exige TDD: definan cómo se corren las pruebas en las reglas de ingeniería.");
  if (a.existing.mcpAzure) w.push("El repo define el MCP de Azure DevOps en .mcp.json. El plugin ya lo trae: conviene quitar esa entrada para no tener dos copias.");
  if (!a.codeowners) w.push("No hay CODEOWNERS. Es opcional, pero sirve para que el tech lead revise cambios de arquitectura.");
  const email = sh("git", ["config", "user.email"], dir);
  if (email && !email.endsWith("@codimersa.com")) w.push(`Tu correo de git en este repo no es de Codimersa (${email.replace(/^[^@]*/, "…")}). Cámbialo con \`git config user.email <correo de trabajo>\`.`);
  return w;
}

function nextSteps(dryRun) {
  if (dryRun) return ["Vuelve a correr el comando sin --dry-run para escribir los archivos."];
  return [
    "Revisa los archivos nuevos y haz commit.",
    "Completa los TODO de docs/flow/engineering-rules.md con el equipo.",
    "Abre el repo en Claude Code, acepta instalar los plugins y corre /ai-flow:setup. Ese paso lee el tablero de Azure y completa el proyecto, los estados y la Wiki.",
  ];
}

// ---------- commands ----------
function adopt(args) {
  const dir = resolve(args._[1] ?? ".");
  if (!existsSync(dir) || !statSync(dir).isDirectory()) fail(`No existe la carpeta ${dir}`);
  const devTool = devToolFlag(args);
  const a = analyze(dir);
  const items = plan(dir, a, { project: args.flags.project, devTool, force: !!args.flags.force });
  const dryRun = !!args.flags["dry-run"];
  if (!dryRun) apply(dir, items);
  report(a, items, dryRun);
  printList("Ojo con esto", warnings(a, dir));
  printList("Siguientes pasos", nextSteps(dryRun));
}

function create(args) {
  const name = args._[1];
  if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name)) fail("Dime el nombre del repo en minúsculas, con números o guiones. Ejemplo: codimersa-ia new servicio-pagos");
  const dir = resolve(args.flags.dir ?? ".", name);
  if (existsSync(dir)) fail(`Ya existe ${dir}. Para un repo que ya existe usa: codimersa-ia adopt ${dir}`);
  const org = args.flags.org ?? "Codimersa";
  const devTool = devToolFlag(args);
  const github = !!args.flags.github;
  if (github && sh("gh", ["auth", "status"]) === null) fail("Para crear el repo en GitHub necesitas `gh auth login` con tu cuenta de Codimersa.");

  mkdirSync(dir, { recursive: true });
  if (sh("git", ["init", "-b", "main"], dir) === null) fail("No pude iniciar git en la carpeta nueva.");
  writeFileSync(join(dir, "README.md"), `# ${name}\n\nEste repo usa el flujo de entrega asistido por IA de Codimersa (plugin \`ai-flow\`).\n\n- Reglas de ingeniería: \`docs/flow/engineering-rules.md\`\n- Contrato de historias: \`docs/flow/story-contract.md\`\n`);

  const a = analyze(dir);
  if (github) a.repository = `${org}/${name}`;
  const items = plan(dir, a, { project: args.flags.project, devTool });
  apply(dir, items);

  sh("git", ["add", "-A"], dir);
  const committed = sh("git", ["commit", "-m", "Set up the Codimersa AI flow"], dir) !== null;
  let pushed = false;
  if (github && committed) pushed = sh("gh", ["repo", "create", `${org}/${name}`, "--private", "--source", ".", "--remote", "origin", "--push"], dir) !== null;

  say(`Repo creado en ${dir}`);
  for (const it of items) say(`  crear    ${it.path}`);
  say();
  say(committed ? "  Primer commit hecho en la rama main." : "  No pude hacer el commit: revisa `git config user.name` y `user.email`.");
  if (github) say(pushed ? `  Repo privado creado y subido: https://github.com/${org}/${name}` : `  No pude crear ${org}/${name} en GitHub. Revisa tus permisos en la organización y créalo a mano.`);
  const steps = [];
  if (!github) steps.push(`Crea el repo en GitHub cuando quieras: gh repo create ${org}/${name} --private --source . --remote origin --push`);
  steps.push(`Protege la rama main en GitHub: PR obligatorio, una aprobación y el check ai-flow-checks.`, ...nextSteps(false).slice(1));
  printList("Ojo con esto", warnings({ ...a, repository: pushed ? a.repository : "", existing: { ...a.existing, isGitRepo: true } }, dir).filter((w) => !w.includes("CODEOWNERS") && !w.includes("comando de pruebas")));
  printList("Siguientes pasos", steps);
}

function devToolFlag(args) {
  const t = args.flags["dev-tool"] ?? "superpowers";
  if (!["superpowers", "spec-kit"].includes(t)) fail("--dev-tool debe ser superpowers o spec-kit.");
  return t;
}
function printList(title, lines) {
  if (!lines.length) return;
  say();
  say(title);
  lines.forEach((l, i) => say(`  ${i + 1}. ${l}`));
}
function fail(msg) {
  process.stderr.write(msg + "\n");
  process.exit(1);
}

const HELP = `codimersa-ia: prepara un repo para el flujo ai-flow

  codimersa-ia new <nombre> [opciones]    Crea un repo nuevo, listo para el flujo
  codimersa-ia adopt [carpeta] [opciones] Analiza un repo que ya existe y le agrega el flujo

Opciones de los dos comandos
  --project "<nombre>"     Proyecto de Azure DevOps. Si no lo pasas, /ai-flow:setup lo pregunta.
  --dev-tool <herramienta> superpowers (por defecto) o spec-kit

Solo para new
  --github                 Crea también el repo privado en GitHub y lo sube
  --org <organización>     Organización de GitHub (por defecto: Codimersa)
  --dir <carpeta>          Dónde crear la carpeta del repo (por defecto: la actual)

Solo para adopt
  --dry-run                Muestra el análisis y lo que haría, sin escribir nada
  --force                  Reemplaza los archivos del flujo que ya existan

Nunca borra nada ni hace commit en un repo que ya existe: deja los cambios para que los revises.
`;

export function main(argv) {
  const args = parseArgs(argv);
  const cmd = args._[0];
  if (cmd === "new") return create(args);
  if (cmd === "adopt") return adopt(args);
  say(HELP);
  if (cmd && cmd !== "help" && !args.flags.help) process.exit(1);
}

const invoked = (() => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (invoked) main(process.argv.slice(2));
