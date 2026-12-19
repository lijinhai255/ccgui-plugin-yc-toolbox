const pageSize = 10000;

async function fetchMarkdown(ctx, link, progress) {
  const url = URL.canParse(link) && new URL(link);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port ||
    !/(^|\.)(feishu\.cn|larksuite\.com)$/.test(url.hostname) ||
    !/^\/(docx|wiki)\/[a-zA-Z0-9]+\/?$/.test(url.pathname)) throw Error("无效的飞书文档链接");

  const source = url.origin + url.pathname;
  let revision, length, content = "";
  for (let offset = 0; length === undefined || offset < length; offset += pageSize) {
    progress(length ? `读取中 · ${Math.floor(offset / length * 100)}%` : "正在读取");
    const args = ["docs", "+fetch", "--as", "user", "--doc", source, "--doc-format", "markdown"];
    if (offset) args.push("--revision-id", String(revision));
    args.push("--jq", `.data.document | [.revision_id, (.content|length), .content[${offset}:${offset + pageSize}]]`);
    const result = await ctx.bridge.invoke("plugin_exec_run", { bin: "lark-cli", args, timeoutMs: 60000 })
      .catch(() => { throw Error("无法运行 lark-cli，请检查安装、执行权限或超时"); });
    if (result.code !== 0) {
      if (/authentication|token_missing|need_user_authorization/.test(result.stderr))
        throw Error('请在终端授权：lark-cli auth login --scope "docx:document:readonly"');
      throw Error("读取失败，请检查网络、飞书授权和文档权限");
    }
    let page;
    try { page = JSON.parse(result.stdout); } catch { throw Error("输出不完整，未保存"); }
    if (!offset) [revision, length] = page;
    if (!Number.isSafeInteger(revision) || !Number.isSafeInteger(length) || length < 1 ||
      page[0] !== revision || page[1] !== length || typeof page[2] !== "string" ||
      Array.from(page[2]).length !== Math.min(pageSize, length - offset))
      throw Error("文档为空、版本变化或内容不完整，未保存");
    content += page[2];
  }
  const heading = content.match(/^<title>(.+)<\/title>/);
  const title = heading?.[1] || content.match(/^# (.+)$/m)?.[1] || url.pathname.split("/").filter(Boolean).pop();
  const name = Array.from(title.replace(/[\p{C}<>:"/\\|?*]/gu, "-").trim()).slice(0, 60).join("") || "文档";
  let fence = "", quote = false, embedded = false;
  const markdown = content.split("\n").map((line, index) => {
    if (!index && heading) return "# " + title;
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) fence = "";
    } else if (marker) fence = marker;
    else if (line === "</callout>") { quote = false; return ""; }
    else if (/^<callout\b/.test(line)) {
      quote = true;
      return "> " + (line.match(/emoji="([^"]+)"/)?.[1] || "提示");
    } else if (/^<readonly-block\b/.test(line)) {
      embedded = true;
      return `> 嵌入内容请[查看飞书原文](${source})。`;
    } else if (heading) line = line.replace(/^(#{1,5} )/, "#$1");
    return quote ? "> " + line : line;
  }).join("\n").trimEnd();
  if (!markdown) throw Error("正文为空，未保存");
  return { file: name + ".md", markdown: markdown + "\n", embedded };
}

export default function activate(ctx) {
  const { createElement: h, Fragment, useState, useEffect } = ctx.react;
  const documents = ctx.documentStorage;

  function Feishu({ value = "" }) {
    const [location, setLocation] = useState("");
    const [input, setInput] = useState(value);
    const [rows, setRows] = useState([]);
    const [busy, setBusy] = useState(false);
    const [warning, setWarning] = useState("");
    useEffect(() => {
      documents.getLocation().then(value => setLocation(value.path)).catch(() => setWarning("请先选择保存目录"));
    }, []);

    async function choose() {
      setBusy(true);
      try {
        const next = await documents.selectLocation("custom");
        setLocation(next.path);
        setWarning("");
      } catch { setWarning("未更改目录。请确认目录可写且没有冲突文件。"); }
      finally { setBusy(false); }
    }

    async function convert() {
      setBusy(true);
      setWarning("");
      const links = input.trim().split(/\s+/);
      setRows(links.map(() => "等待中"));
      try {
        for (const [index, link] of links.entries()) {
          const update = message => setRows(previous => previous.map((row, position) => position === index ? message : row));
          try {
            const { file, markdown, embedded } = await fetchMarkdown(ctx, link, update);
            if ((await documents.getLocation()).path !== location) throw Error("保存目录已改变，请重新打开工具箱");
            await documents.writeTextAtomic(file, markdown, null).catch(() => {
              throw Error("未保存 " + file + "，请检查同名文件或目录权限");
            });
            update("已保存 · " + file + (embedded ? "（嵌入内容见原文）" : ""));
          } catch (error) { update("失败 · " + error.message); }
        }
      } finally { setBusy(false); }
    }

    return <section>
      <h2>飞书文档转 Markdown</h2>
      <p>使用本机 lark-cli 的授权。图片和嵌入内容可能需要联网查看。</p>
      <label>文档链接<textarea value={input} disabled={busy} onChange={event => setInput(event.target.value)}
        rows={5} placeholder="每行一个飞书 Docx 或 Wiki 链接" /></label>
      <div className="yc-tools-path"><span>{location || "未选择目录"}</span>
        <button disabled={busy} onClick={choose}>选择目录</button></div>
      <p>切换目录会迁移工具箱已有文件。新文档按标题命名，不覆盖同名文件。</p>
      {warning && <p role="alert">{warning}</p>}
      <button className="yc-tools-go" disabled={busy || !location || !input.trim()} onClick={convert}>
        {busy ? "处理中…" : "开始转换"}
      </button>
      <ol aria-live="polite">{rows.map((row, index) => <li key={index}>{row}</li>)}</ol>
    </section>;
  }

  const templates = { audit: "UI 对照审查", feishu: "飞书转 Markdown", json: "JSON 格式化", dedupe: "按行去重", replace: "文本替换" };
  const builtins = [{ kind: "feishu" }, { kind: "audit" }, { kind: "history", name: "审查历史" }];

  async function command(...args) {
    const result = await ctx.bridge.invoke("plugin_exec_run", { bin: "yc-toolbox", args, timeoutMs: 295000 })
      .catch(() => { throw Error("请检查工具箱本地命令是否已安装、已授权或运行超时"); });
    if (result.code !== 0) throw Error(result.stderr || "运行失败");
    return JSON.parse(result.stdout);
  }

  function TextTool({ tool }) {
    const [input, setInput] = useState("");
    const [search, setSearch] = useState(tool.value);
    const [replacement, setReplacement] = useState("");
    let output = "";
    try {
      if (tool.kind === "json") output = input && JSON.stringify(JSON.parse(input), null, 2);
      if (tool.kind === "dedupe") output = [...new Set(input.split(/\r?\n/))].join("\n");
      if (tool.kind === "replace") output = search ? input.split(search).join(replacement) : input;
    } catch { output = "JSON 格式无效"; }
    return <section><h2>{tool.name}</h2>
      {tool.kind === "replace" && <><input placeholder="查找" value={search} onChange={event => setSearch(event.target.value)}/>
        <input placeholder="替换为" value={replacement} onChange={event => setReplacement(event.target.value)}/></>}
      <textarea rows={6} placeholder="输入文本" value={input} onChange={event => setInput(event.target.value)}/>
      <textarea rows={6} readOnly value={output} aria-label="结果"/>
    </section>;
  }

  function Toolbox() {
    const [tools, setTools] = useState([]);
    const [catalog, setCatalog] = useState([]);
    const [reports, setReports] = useState([]);
    const [tool, select] = useState(builtins[0]);
    const [editing, edit] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, show] = useState("");
    const [confirm, ask] = useState(false);
    async function run(action) {
      setBusy(true);
      show("");
      try { await action(); } catch (error) { show(error.message); }
      finally { setBusy(false); }
    }
    function choose(next, editing = false) {
      select(next);
      edit(editing);
      ask(false);
      show("");
    }
    async function reload() {
      setTools(await command("list"));
      setCatalog(await command("catalog"));
      setReports(await command("history"));
    }
    useEffect(() => { run(reload); }, []);
    const update = patch => select({ ...tool, ...patch });
    const scenes = catalog.filter(item => item.project === tool.project);
    const valid = scenes.some(item => item.scenario === tool.scenario);
    async function save() {
      const id = await command("save", JSON.stringify(tool), ...(tool.id ? [tool.id] : []));
      const next = await command("list");
      setTools(next);
      choose(next.find(item => item.id === id));
    }
    const picker = <>
      <label>项目<select value={tool.project || ""} onChange={event => update({ project: event.target.value, scenario: "" })}>
        <option value="">选择 BackstopJS 项目</option>
        {[...new Set(catalog.map(item => item.project))].map(project => <option key={project}>{project}</option>)}
      </select></label>
      <label>场景<select value={tool.scenario || ""} onChange={event => update({ scenario: event.target.value })}>
        <option value="">选择页面状态</option>
        {scenes.map(item => <option key={item.scenario} value={item.scenario}>{item.label} · {item.scenario}</option>)}
      </select></label>
    </>;
    return <div className="yc-tools"><main>
      <div className="yc-tools-path"><h1>工具箱</h1><nav>
        <button disabled={busy} onClick={() => run(reload)}>刷新</button>
        <button disabled={busy} className="yc-tools-go" onClick={() => choose({ name: "", kind: "audit" }, true)}>＋ 创建工具</button>
      </nav></div>
      <fieldset disabled={busy}>
        <nav>{[...builtins, ...tools].map(item => <button key={item.id || item.kind}
          aria-pressed={!editing && (item.id ? item.id === tool.id : !tool.id && item.kind === tool.kind)}
          onClick={() => choose(item)}>{item.name || templates[item.kind]}</button>)}</nav>
        {editing ? <section><h2>{tool.id ? "编辑工具" : "创建工具"}</h2>
          <p>也可以在 Codex 中说「给工具箱添加一个按行去重工具」，完成后点刷新。</p>
          <label>工具名称<input maxLength={40} value={tool.name} onChange={event => update({ name: event.target.value })}/></label>
          <label>工具模板<select value={tool.kind} onChange={event => update({ kind: event.target.value, value: "" })}>
            {Object.entries(templates).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {tool.kind === "audit" && picker}
          {["feishu","replace"].includes(tool.kind) && <label>{tool.kind === "replace" ? "默认查找文本" : "默认文档链接"}
            <input maxLength={500} value={tool.value || ""} onChange={event => update({ value: event.target.value })}/></label>}
          <nav><button className="yc-tools-go" disabled={!tool.name.trim() || (tool.kind === "audit" && !valid)}
            onClick={() => run(save)}>保存工具</button><button onClick={() => choose(builtins[0])}>取消</button></nav>
        </section> : <>
          {tool.id && <nav><button onClick={() => choose(tool, true)}>编辑</button>
            <button onClick={() => choose({ ...tool, id: undefined, name: tool.name + " 副本" }, true)}>复制</button>
            <button onClick={() => confirm ? run(async () => {
              await command("delete", tool.id);
              choose(builtins[0]);
              setTools(await command("list"));
            }) : ask(true)}>{confirm ? "确认删除" : "删除"}</button>
            {confirm && <button onClick={() => ask(false)}>取消</button>}</nav>}
          {tool.kind === "feishu" ? <Feishu key={tool.id || "default"} value={tool.value}/> :
            tool.kind === "history" ? <section><h2>最近审查</h2>
              {!reports.length && <p>暂无报告</p>}
              {reports.map(item => <p key={item.run + item.project} className="yc-tools-path">{item.project} · {item.run}
                <button onClick={() => run(async () => show(await command("open", item.run, item.project)))}>打开报告</button></p>)}
            </section> : tool.kind === "audit" ? <section><h2>{tool.name || templates.audit}</h2>
              <p>使用本机已有场景。新增项目请先在 BackstopJS 配置测试地址、设计基准和元素映射。</p>
              {picker}
              <p>运行会访问测试页面，并尝试将 PDF 写入业务项目。像素差异需结合报告核对。</p>
              <nav>{["check","audit"].map(action => <button key={action} disabled={!valid}
                className={action === "audit" ? "yc-tools-go" : ""} onClick={() => run(async () => {
                  try { show(await command(action, tool.project, tool.scenario)); }
                  finally { if (action === "audit") setReports(await command("history")); }
                })}>{action === "check" ? "检查配置" : "开始审查"}</button>)}</nav>
            </section> : <TextTool key={tool.id} tool={tool}/>}
        </>}
      </fieldset>
      <pre role="status">{busy ? "处理中…" : message}</pre>
    </main></div>;
  }
  function Icon({ className }) {
    return <svg className={className} width="18" height="18" viewBox="0 0 24 24" stroke="currentColor"
      strokeWidth="1.7" fill="none" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="7" width="20" height="14" rx="3"/><path d="M8 7V4h8v3M2 13h20M9 11v4m6-4v4"/>
    </svg>;
  }
  const label = () => "工具箱";
  const open = () => ctx.ui.openCenterTab("tools");
  ctx.ui.registerCenterTab({ key: "tools", title: label, icon: Icon, component: Toolbox });
  ctx.ui.registerSidebarNav({ key: "tools", label, icon: Icon, onOpen: open });
  ctx.ui.registerCommand({ key: "tools", title: label, keywords: () => ["飞书", "Markdown", "工具箱"], run: open });
}
