#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const root = fileURLToPath(new URL("../../backstopjs/", import.meta.url));
const projects = join(root, "Project");
const runs = join(root, "runs");
const valid = value => typeof value === "string" && /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,119}$/.test(value);

function catalog() {
  if (!existsSync(projects)) return [];
  return readdirSync(projects, { withFileTypes: true }).flatMap(entry => {
    if (!entry.isDirectory() || !valid(entry.name)) return [];
    const file = join(projects, entry.name, "project.config.json");
    if (!existsSync(file)) return [];
    const config = JSON.parse(readFileSync(file, "utf8"));
    return config.scenarios.filter(scene => valid(scene.id)).map(scene => ({
      project: entry.name, scenario: scene.id, label: scene.label || scene.id,
    }));
  });
}

function verify(project, scenario) {
  if (!catalog().some(item => item.project === project && item.scenario === scenario))
    throw Error("请先在 BackstopJS 配置该项目和场景");
}

function history() {
  const reports = [];
  if (!existsSync(runs)) return reports;
  for (const run of readdirSync(runs).sort().reverse()) {
    if (!/^\d{4}-[\dT-]+Z$/.test(run)) continue;
    for (const project of readdirSync(join(runs, run))) {
      if (!valid(project)) continue;
      const file = join(runs, run, project, "index.html");
      if (existsSync(file) && realpathSync(file) === file) reports.push({ run, project });
    }
    if (reports.length >= 50) break;
  }
  return reports;
}

function execute(command, first, second) {
  if (command === "catalog") return catalog();
  if (command === "history") return history();
  if (command === "open") {
    if (!history().some(item => item.run === first && item.project === second)) throw Error("报告不存在");
    execFileSync("/usr/bin/open", [join(runs, first, second, "index.html")]);
    return "已打开报告";
  }
  if (command === "check" || command === "audit") {
    verify(first, second);
    const args = ["src/cli.js", "--project", first, "--scenario", second];
    if (command === "check") args.push("--check-config");
    try {
      return execFileSync(process.execPath, args, {
        cwd: root, timeout: 280000, encoding: "utf8", stdio: "pipe",
      }).trim().slice(-8000);
    } catch (error) {
      throw Error((error.stderr || error.message).slice(0, 900));
    }
  }

  const directory = join(homedir(), ".yc-toolbox");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(join(directory, "tools.db"));
  database.exec("CREATE TABLE IF NOT EXISTS tools (id TEXT PRIMARY KEY, name TEXT UNIQUE, kind TEXT, project TEXT, scenario TEXT, value TEXT)");
  if (command === "list") return database.prepare("SELECT * FROM tools ORDER BY rowid").all();
  if (command === "delete") {
    if (!database.prepare("DELETE FROM tools WHERE id=?").run(first).changes) throw Error("工具不存在");
    return "已删除";
  }
  if (command !== "save") throw Error("支持 list/save/delete/catalog/check/audit/history/open");
  const spec = JSON.parse(first);
  const name = spec.name?.trim();
  if (!name || name.length > 40 || !["audit","feishu","json","replace","dedupe"].includes(spec.kind))
    throw Error("名称须为 1–40 字且模板必须有效");
  const audit = spec.kind === "audit";
  if (audit) verify(spec.project, spec.scenario);
  const value = spec.value ?? "";
  if (typeof value !== "string" || value.length > 500) throw Error("默认值最多 500 字");
  const id = second || randomUUID();
  const fields = [name, spec.kind, audit ? spec.project : "", audit ? spec.scenario : "", value, id];
  const query = second ? "UPDATE tools SET name=?,kind=?,project=?,scenario=?,value=? WHERE id=?" :
    "INSERT INTO tools (name,kind,project,scenario,value,id) VALUES (?,?,?,?,?,?)";
  try {
    if (!database.prepare(query).run(...fields).changes) throw Error("工具不存在");
  } catch (error) {
    if (error.message.includes("UNIQUE")) throw Error("工具名已存在");
    throw error;
  }
  return id;
}

try {
  const output = JSON.stringify(execute(...process.argv.slice(2)));
  if (Buffer.byteLength(output) > 64000) throw Error("结果超过宿主限制，请减少配置数量");
  console.log(output);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
