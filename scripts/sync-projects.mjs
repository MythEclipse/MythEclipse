#!/usr/bin/env node
// Regenerates the "Selected Work" block in README.md from the hub project
// catalogue:
//   https://raw.githubusercontent.com/MythEclipse/hub/refs/heads/main/apps/web/src/lib/projects.ts
//
// The catalogue is TypeScript. We fetch it, drop its type-only imports, import
// the module with Node's type stripping (or tsx as a fallback in the workflow),
// and render one table row per project between the projects markers.

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SOURCE =
  "https://raw.githubusercontent.com/MythEclipse/hub/refs/heads/main/apps/web/src/lib/projects.ts";
const README = "README.md";

const res = await fetch(SOURCE);
if (!res.ok) {
  console.error(`Failed to fetch ${SOURCE}: HTTP ${res.status}`);
  process.exit(1);
}
const src = await res.text();

const dir = await mkdtemp(path.join(tmpdir(), "mytheclipse-projects-"));
let projects;
try {
  const file = path.join(dir, "projects.ts");
  // Type-only imports are erased by the compiler anyway; removing them keeps
  // the downloaded file self-contained for Node's type stripper.
  const stripped = src.replace(/^\s*import\s+type\s+[^;]+;?\s*$/gm, "");
  await writeFile(file, stripped);
  const mod = await import(pathToFileURL(file).href);
  projects = mod.projects;
} finally {
  await rm(dir, { recursive: true, force: true });
}

if (!Array.isArray(projects) || projects.length === 0) {
  console.error("projects.ts exported no projects; refusing to blank the README");
  process.exit(1);
}

const cell = (s) =>
  String(s ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|")
    .trim();

function row(p) {
  const links = Array.isArray(p.links) ? p.links : [];
  const source =
    links.find((l) => l.label === "Source") ??
    links.find((l) => /github\.com/i.test(l.href)) ??
    links[0];
  const live = links.find((l) => l !== source);
  const name = source ? `[${cell(p.name)}](${source.href})` : cell(p.name);
  const extra = live ? ` · [${cell(live.label)}](${live.href})` : "";
  const tagline = p.tagline?.en ?? "";
  const stack = (p.stack ?? []).map((s) => `\`${cell(s)}\``).join(", ");
  return `| ${name}${extra} | ${cell(tagline)} | ${stack} |`;
}

const table = [
  "| Project | What it is | Stack |",
  "| --- | --- | --- |",
  ...projects.map(row),
].join("\n");

const text = await readFile(README, "utf8");
const block = /(<!-- projects:start[^>]*-->)[\s\S]*?(<!-- projects:end -->)/;
if (!block.test(text)) {
  console.error("projects markers not found in README.md");
  process.exit(1);
}
const next = text.replace(block, (_m, start, end) => `${start}\n${table}\n${end}`);
await writeFile(README, next);
console.log(`rendered ${projects.length} projects from projects.ts`);
