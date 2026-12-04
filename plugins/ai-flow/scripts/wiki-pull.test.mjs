import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { flatten, localFile, classify, ideaState, summary, pageLink, renderIndex, pull } from "./wiki-pull.mjs";

const CONFIG = {
  organization: "codimersa",
  project: "Transformación 2.0",
  wiki: { name: "Transformación-2.0.wiki", ideasPath: "/Ideas", epicsPath: "/Epicas" },
};

test("flatten turns the nested page tree into a flat list, parents first", () => {
  const tree = {
    path: "/Epicas",
    gitItemPath: "/Epicas.md",
    isParentPage: true,
    subPages: [
      { path: "/Epicas/KYC", gitItemPath: "/Epicas/KYC.md", subPages: [{ path: "/Epicas/KYC/PRD", gitItemPath: "/Epicas/KYC/PRD.md", subPages: [] }] },
    ],
  };
  assert.deepEqual(
    flatten(tree).map((p) => p.path),
    ["/Epicas", "/Epicas/KYC", "/Epicas/KYC/PRD"],
  );
});

test("localFile keeps the wiki path, and replaces what a file name can't hold", () => {
  assert.equal(localFile("/Ideas/Validar-cedula-y-RUC"), join("Ideas", "Validar-cedula-y-RUC.md"));
  assert.equal(localFile("/Epicas/Validar cédula (PRUEBA)/PRD"), join("Epicas", "Validar cédula (PRUEBA)", "PRD.md"));
  assert.equal(localFile('/Ideas/a:b*c?"d"<e>|f'), join("Ideas", "a-b-c--d--e--f.md"));
  assert.equal(localFile("/Ideas/../../etc/passwd"), join("Ideas", "-", "-", "etc", "passwd.md"));
});

test("classify tells new, changed, same and gone by the content's id", () => {
  const before = [
    { path: "/Ideas/A", objectId: "1" },
    { path: "/Ideas/B", objectId: "2" },
    { path: "/Ideas/C", objectId: "3" },
  ];
  const now = [
    { path: "/Ideas/A", objectId: "1" },
    { path: "/Ideas/B", objectId: "9" },
    { path: "/Ideas/D", objectId: "4" },
  ];
  assert.deepEqual(classify(before, now), [
    { path: "/Ideas/A", objectId: "1", state: "same" },
    { path: "/Ideas/B", objectId: "9", state: "changed" },
    { path: "/Ideas/D", objectId: "4", state: "new" },
    { path: "/Ideas/C", objectId: "3", state: "gone" },
  ]);
});

test("a page whose content id is unknown counts as changed, never as same", () => {
  assert.equal(classify([{ path: "/A", objectId: "1" }], [{ path: "/A", objectId: undefined }])[0].state, "changed");
});

test("ideaState reads the state line, bold or not, and keeps other values as written", () => {
  assert.equal(ideaState("# X\n\n**Estado:** borrador\n"), "borrador");
  assert.equal(ideaState("Estado: Lista\n"), "lista");
  assert.equal(ideaState("**Estado:** idea, sin priorizar.\n"), "idea, sin priorizar");
  assert.equal(ideaState("# X\n\nNada aquí.\n"), "");
});

test("summary is the first line of text, without headings, state lines or markup", () => {
  const page = "# Título\n\n**Estado:** borrador\n**Quién lo pide:** Compras\n\n## Problema\nLos **proveedores** se duplican y los pagos se parten.\n";
  assert.equal(summary(page), "Los proveedores se duplican y los pagos se parten.");
  assert.equal(summary("# Solo título\n"), "");
  assert.equal(summary("x".repeat(300)).length, 160);
});

test("pageLink encodes the project, the wiki name and the path", () => {
  assert.equal(
    pageLink(CONFIG, "/Ideas/Validar cédula"),
    "https://dev.azure.com/codimersa/Transformaci%C3%B3n%202.0/_wiki/wikis/Transformaci%C3%B3n-2.0.wiki?pagePath=%2FIdeas%2FValidar%20c%C3%A9dula",
  );
});

test("renderIndex lists the context page, the ideas with their state, and each epic with its pages", () => {
  const pages = [
    { path: "/Contexto", file: "Contexto.md" },
    { path: "/Ideas", file: "Ideas.md" },
    { path: "/Ideas/Proveedores", file: "Ideas/Proveedores.md", ideaState: "borrador", summary: "Se duplican." },
    { path: "/Epicas", file: "Epicas.md" },
    { path: "/Epicas/KYC", file: "Epicas/KYC.md" },
    { path: "/Epicas/KYC/PRD", file: "Epicas/KYC/PRD.md" },
  ];
  const md = renderIndex(CONFIG, pages, [], "2026-12-04");
  assert.match(md, /\[Contexto\]\(Contexto\.md\)/);
  assert.match(md, /\[Proveedores\]\(Ideas\/Proveedores\.md\).*borrador.*Se duplican\./);
  assert.match(md, /\[KYC\]\(Epicas\/KYC\.md\).*\[PRD\]\(Epicas\/KYC\/PRD\.md\)/s);
  assert.doesNotMatch(md, /\[Ideas\]\(Ideas\.md\)/);
});

test("renderIndex says so when the context page doesn't exist", () => {
  assert.match(renderIndex(CONFIG, [], ["/Contexto"], "2026-12-04"), /\/Contexto.*no existe|doesn't exist/i);
});

// A stand-in for the wiki: `api(url)` answers like Azure DevOps does.
function fakeWiki(pages) {
  const calls = [];
  const tree = (root) => {
    const kids = (p) => Object.keys(pages).filter((k) => k.startsWith(p + "/") && !k.slice(p.length + 1).includes("/"));
    const node = (p) => ({ path: p, gitItemPath: p + ".md", subPages: kids(p).map(node) });
    return node(root);
  };
  const api = async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (u.pathname.endsWith("/items")) {
      return { value: Object.entries(pages).map(([p, c]) => ({ path: p + ".md", objectId: "id-" + c.length + c.slice(0, 8) })) };
    }
    if (u.pathname.endsWith("/pages")) {
      const path = u.searchParams.get("path");
      if (!(path in pages)) return null;
      return u.searchParams.get("includeContent") === "true" ? { path, content: pages[path] } : tree(path);
    }
    return { repositoryId: "repo-1", mappedPath: "/" };
  };
  return { api, calls };
}

test("pull writes every page with its header, the index, and reports what it did", async () => {
  const out = mkdtempSync(join(tmpdir(), "wiki-pull-"));
  const { api } = fakeWiki({ "/Ideas": "carpeta", "/Ideas/A": "# A\n\n**Estado:** borrador\n\nTexto de A.\n", "/Epicas": "carpeta", "/Epicas/E": "# E\n", "/Epicas/E/PRD": "# PRD\n" });
  const r = await pull({ config: CONFIG, out, api, today: "2026-12-04" });
  assert.deepEqual(r.missing, ["/Contexto"]);
  assert.deepEqual(r.pages.map((p) => [p.path, p.state]), [
    ["/Ideas", "new"],
    ["/Ideas/A", "new"],
    ["/Epicas", "new"],
    ["/Epicas/E", "new"],
    ["/Epicas/E/PRD", "new"],
  ]);
  const a = readFileSync(join(out, "Ideas", "A.md"), "utf8");
  assert.match(a, /^<!-- Copy of the wiki page \/Ideas\/A, brought on 2026-12-04\. Read only/);
  assert.ok(a.endsWith("# A\n\n**Estado:** borrador\n\nTexto de A.\n"));
  assert.match(readFileSync(join(out, "INDEX.md"), "utf8"), /\[A\]\(Ideas\/A\.md\).*borrador.*Texto de A\./);
  assert.equal(JSON.parse(readFileSync(join(out, "index.json"), "utf8")).pages.length, 5);
});

test("a second pull fetches only what changed, and removes what is gone from the wiki", async () => {
  const out = mkdtempSync(join(tmpdir(), "wiki-pull-"));
  await pull({ config: CONFIG, out, api: fakeWiki({ "/Ideas": "c", "/Ideas/A": "uno", "/Ideas/B": "dos" }).api, today: "2026-12-04" });
  const second = fakeWiki({ "/Ideas": "c", "/Ideas/A": "uno cambiado", "/Ideas/C": "tres" });
  const r = await pull({ config: CONFIG, out, api: second.api, today: "2026-12-05" });
  assert.deepEqual(r.pages.map((p) => [p.path, p.state]), [
    ["/Ideas", "same"],
    ["/Ideas/A", "changed"],
    ["/Ideas/C", "new"],
    ["/Ideas/B", "gone"],
  ]);
  const fetched = second.calls.filter((u) => u.includes("includeContent=true")).map((u) => new URL(u).searchParams.get("path"));
  assert.deepEqual(fetched.sort(), ["/Ideas/A", "/Ideas/C"]);
  assert.equal(existsSync(join(out, "Ideas", "B.md")), false);
  assert.match(readFileSync(join(out, "Ideas", "A.md"), "utf8"), /uno cambiado$/);
});

test("status reports the same comparison and writes nothing", async () => {
  const out = mkdtempSync(join(tmpdir(), "wiki-pull-"));
  const { api, calls } = fakeWiki({ "/Ideas": "c", "/Ideas/A": "uno" });
  const r = await pull({ config: CONFIG, out, api, today: "2026-12-04", statusOnly: true });
  assert.deepEqual(r.pages.map((p) => p.state), ["new", "new"]);
  assert.equal(existsSync(join(out, "index.json")), false);
  assert.equal(calls.some((u) => u.includes("includeContent=true")), false);
});

test("a file someone left in the copy that the index doesn't know is never deleted", async () => {
  const out = mkdtempSync(join(tmpdir(), "wiki-pull-"));
  mkdirSync(join(out, "Ideas"), { recursive: true });
  writeFileSync(join(out, "Ideas", "mine.md"), "notas");
  await pull({ config: CONFIG, out, api: fakeWiki({ "/Ideas": "c" }).api, today: "2026-12-04" });
  assert.equal(readFileSync(join(out, "Ideas", "mine.md"), "utf8"), "notas");
});
