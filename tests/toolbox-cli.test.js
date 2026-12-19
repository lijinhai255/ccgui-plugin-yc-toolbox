import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("AI 创建与工具箱共用持久化列表，只接受已知模板", context => {
  const home = mkdtempSync(join(tmpdir(), "yc-tools-"));
  context.after(() => rmSync(home, { recursive: true }));
  function run(...args) {
    return spawnSync(process.execPath, ["scripts/yc-toolbox.mjs", ...args], {
      env: { ...process.env, HOME: home }, encoding: "utf8",
    });
  }
  const spec = JSON.stringify({ name: "排版", kind: "json" });
  assert.equal(run("save", spec).status, 0);
  assert.notEqual(run("save", spec).status, 0);
  assert.notEqual(run("save", '{"name":"shell","kind":"exec"}').status, 0);
  assert.notEqual(run("open", "../../bad", "DEMO").status, 0);
  const [tool] = JSON.parse(run("list").stdout);
  assert.equal(tool.name, "排版");
  assert.equal(run("save", '{"name":"新名","kind":"json"}', tool.id).status, 0);
  assert.equal(JSON.parse(run("list").stdout)[0].name, "新名");
  assert.equal(run("delete", tool.id).status, 0);
  assert.deepEqual(JSON.parse(run("list").stdout), []);
});
