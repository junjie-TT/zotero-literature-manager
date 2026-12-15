# Zotero Literature Manager

简体中文 · [English](README.en.md)

一个部署在 ChatGPT Sites 上的私人文献管理面板和 MCP 服务。Zotero Web API 管理条目、分类、标签和笔记。新增 PDF 使用 Koofr WebDAV，Zotero 客户端按原生同步格式读取附件。

## 项目结构

| 路径 | 职责 |
| --- | --- |
| `src/worker.mjs` | Sites 身份检查、MCP、Dashboard API、Zotero API 和 D1 操作 |
| `src/storage/koofr.mjs` | WebDAV 连接、ZIP 与属性文件、完整性校验 |
| `src/index.html` | 中英文 Dashboard |
| `src/sources.json` | 可选的已人工核对 PDF 来源映射，仓库默认是空对象 |
| `scripts/build.mjs` | 打包页面和 Worker |
| `tests/test.mjs` | 内存 SQLite、模拟 Zotero API 和 WebDAV 的回归测试 |

Dashboard 和 MCP 共用服务端操作。D1 保存设置、操作历史、待确认操作和附件上传状态。服务端先写入并核验 WebDAV ZIP 和属性文件，再通过 Zotero API 注册子附件。既有 Zotero Storage 文件仍可回读。

## 本地构建和测试

需要 Node.js 24 和 npm。

```bash
npm ci
npm test
```

测试会先构建 Worker。默认测试使用模拟服务，无需 Zotero 或 Koofr 凭据。构建入口为 `dist/server/index.js`，可用 `npm run build` 单独生成。

## 部署到 ChatGPT Sites

1. 创建仅自己可见的 Site，复制 `.openai/hosting.example.json` 到 `.openai/hosting.json`，填入自己的 Site ID。
2. 保留 MCP 能力和名为 `DB` 的 D1 绑定。Worker 依赖 Sites 提供受保护的访问和可信的访客身份头。
3. 在站点管理设置的 **Environment variables** 下添加三个 Secret。

   | 变量 | 用途 |
   | --- | --- |
   | `ZOTERO_API_KEY` | Zotero 个人库 API Key。需要读取权限，写入和 Notes 操作需要相应授权 |
   | `KOOFR_USERNAME` | Koofr 登录邮箱 |
   | `KOOFR_APP_PASSWORD` | Koofr 应用专用密码 |

4. 用 Sites 的私有发布流程部署构建产物。站点设置可检查 Zotero 权限和 WebDAV 文件夹。

Koofr 地址为 `https://app.koofr.net/dav/Koofr/zotero/`，与客户端的 WebDAV 文件夹对应。订阅论文通过浏览器完成机构登录并手动取得有权保存的文件。个人配置、构建产物和附件都由 Git 忽略。

## 官方资料

- [Zotero API v3](https://www.zotero.org/support/dev/web_api/v3/start)
- [Zotero 文件同步](https://www.zotero.org/support/sync#file_syncing)
- [Zotero WebDAV 客户端实现](https://github.com/zotero/zotero/blob/main/chrome/content/zotero/xpcom/storage/webdav.js)
