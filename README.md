# 工具箱

侧边栏打开「工具箱」，可批量导出飞书文档、运行已有 UI 审查场景、查看报告，或创建 JSON 格式化、按行去重和文本替换工具。支持编辑、复制和删除。Codex 添加工具后点「刷新」。

## 本机依赖

市场安装只包含界面，不会自动安装命令或浏览器。飞书导出需单独安装并授权 lark-cli，导出到所选目录，不覆盖同名文件。图片和嵌入内容可能需要联网查看。

管理工具需要 Node.js 24。在本仓库根目录执行以下命令，确保 ~/.local/bin 在客户端搜索路径内。已有同名文件时请先核对，不要强制覆盖。

    mkdir -p ~/.local/bin ~/.codex/skills
    ln -s "$PWD/scripts/yc-toolbox.mjs" ~/.local/bin/yc-toolbox
    ln -s "$PWD/skills/yc-toolbox" ~/.codex/skills/yc-toolbox
    ~/.local/bin/yc-toolbox list

工具配置保存在 ~/.yc-toolbox/tools.db，请勿填写密钥。UI 审查需同级目录 backstopjs 中已配置的 Project、src/cli.js、依赖和 Playwright Chromium，并非通用 BackstopJS 安装。运行前检查场景；审查会访问测试地址，可能使用已配置的登录态，并尝试输出 PDF 到业务项目。历史报告用 macOS 默认浏览器打开。

权限：侧边栏、中心页、命令入口、插件文档存储，以及运行 lark-cli 和 yc-toolbox 两个本地命令。

## 构建与限制

Node 24 下运行 `npm ci --ignore-scripts && npm test`，产物位于 dist。此社区版与私有市场版使用不同插件 ID，建议只启用一个。本仓库不含业务审查引擎、项目、基准图、登录态或报告。没有配套审查工作区时项目列表为空，仍可使用其他工具。只在受信任的工作区启用审查。
