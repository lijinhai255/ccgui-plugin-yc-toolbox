import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";

test("工具箱跨窗口恢复目录，固定版本读取长文并拒绝覆盖和外站", async context => {
  const files = { "main.js": readFileSync("dist/main.js") };
  const { default: activate } = await import("data:text/javascript;base64," + files["main.js"].toString("base64"));
  const { window } = new JSDOM("<main></main>");
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.querySelector("main"));
  context.after(() => { act(() => root.unmount()); window.close(); });
  const content = "<title>课程</title>\n\n# 目标\n\n" + "长文🚀".repeat(11000) + "\n\n```bash\n# 示例\n```";
  let tab, entry, command, opened, directory = "/notes", calls = 0;
  const saved = new Map();
  const host = {
    react: React,
    ui: {
      registerCenterTab(value) { tab = value; },
      registerCommand(value) { command = value; },
      registerSidebarNav(value) { entry = value; },
      openCenterTab(key) { opened = key; },
    },
    documentStorage: {
      async getLocation() { return { path: directory }; },
      async selectLocation() { directory = "/chosen"; return { path: directory }; },
      async writeTextAtomic(name, markdown, version) {
        assert.equal(version, null);
        if (saved.has(name)) throw Error("conflict");
        saved.set(name, markdown);
        return { version: "1" };
      },
    },
    bridge: { async invoke(action, { bin, args }) {
      assert.equal(action, "plugin_exec_run");
      if (bin === "yc-toolbox") return { code: 0, stdout: "[]" };
      assert.equal(bin, "lark-cli");
      assert.ok(args.includes("https://example.feishu.cn/docx/abc"));
      const [, start, end] = args.at(-1).match(/content\[(\d+):(\d+)\]/);
      if (+start) assert.equal(args[args.indexOf("--revision-id") + 1], "8");
      calls++;
      const stdout = JSON.stringify([8, Array.from(content).length, Array.from(content).slice(+start, +end).join("")]);
      assert.ok(Buffer.byteLength(stdout) < 65536);
      return { code: 0, stdout };
    }},
  };
  const mount = async () => {
    activate(host);
    assert.equal(entry.label(), "工具箱");
    assert.equal(tab.title(), "工具箱");
    assert.equal(command.title(), "工具箱");
    entry.onOpen();
    assert.equal(opened, tab.key);
    assert.equal(command.key, tab.key);
    await act(async () => root.render(React.createElement(tab.component)));
  };
  const click = async label => act(async () => [...document.querySelectorAll("button")].find(button => button.textContent.includes(label)).click());
  await mount();
  await click("选择目录");
  await mount();
  assert.match(document.body.textContent, /chosen/);
  const input = document.querySelector("textarea");
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set.call(input,
      "https://evil.test/docx/abc\nhttps://example.feishu.cn/docx/abc?extra=1");
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await click("开始转换");
  assert.ok(calls > 1);
  assert.match(document.body.textContent, /无效/);
  assert.equal(saved.get("课程.md"), content.replace("<title>课程</title>", "# 课程").replace("# 目标", "## 目标") + "\n");
  await click("开始转换");
  assert.match(document.body.textContent, /同名/);
  assert.equal(saved.size, 1);
});
