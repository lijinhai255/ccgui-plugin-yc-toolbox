---
name: yc-toolbox
description: 当用户要求在工具箱创建、添加、修改、复制或查看工具，或把 BackstopJS 审查场景保存为快捷工具时使用。
---

使用本机 ~/.local/bin/yc-toolbox。先 list 查看已有工具。创建调用 save，参数为单个 JSON 字符串，用参数数组传递，勿拼接 shell。例：

    ~/.local/bin/yc-toolbox save '{"name":"首页审查","kind":"audit","project":"DEMO","scenario":"home"}'

audit 必须先用 catalog 确认项目和场景，再用 check 项目 场景 核对地址；缺少配置时询问用户，不能冒用别的场景。其他 kind 为 feishu（value 可预填飞书链接）、json（格式化）、dedupe（按行去重）、replace（value 为默认查找文本）。不要存密钥。修改时在 JSON 参数后加已有 id，复制时换名不传 id。只有明确要求删除才用 delete id。保存后 list 核对并提醒已打开的工具箱点刷新。创建不等于授权执行审查。未支持的工具应说明需新增模板，不能伪造成功或执行任意命令。
