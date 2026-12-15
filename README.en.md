# Zotero Literature Manager

[简体中文](README.md) · English

A private literature management dashboard and MCP service hosted on ChatGPT Sites. The Zotero Web API manages items, collections, tags, and notes. New PDF attachments go to Koofr WebDAV in the format Zotero clients use for file syncing.

## Project structure

| Path | Responsibility |
| --- | --- |
| [`src/worker.mjs`](src/worker.mjs) | Sites identity checks, MCP, dashboard API, Zotero API, and D1 operations |
| [`src/storage/koofr.mjs`](src/storage/koofr.mjs) | WebDAV connection, ZIP archives, property files, and integrity checks |
| [`src/index.html`](src/index.html) | English and Simplified Chinese dashboard |
| [`src/sources.json`](src/sources.json) | Optional mapping of manually verified PDF sources, empty by default |
| [`scripts/build.mjs`](scripts/build.mjs) | Dashboard and Worker bundling |
| [`tests/test.mjs`](tests/test.mjs) | Regression tests with in-memory SQLite and mocked Zotero and WebDAV services |

The dashboard and MCP service share the same server-side operations. D1 stores settings, operation history, pending confirmations, and attachment upload state. The Worker writes and verifies the WebDAV ZIP and property files before registering the child attachment through the Zotero API. It can still read existing files in Zotero Storage.

## Build and test locally

Use Node.js 24 and npm.

```bash
npm ci
npm test
```

The test command builds the Worker first. Default tests use mocked services and require no Zotero or Koofr credentials. To build without running tests, use `npm run build`. The Worker entry point is `dist/server/index.js`.

## Deploy to ChatGPT Sites

1. Create a Site visible only to you. Copy [`.openai/hosting.example.json`](.openai/hosting.example.json) to `.openai/hosting.json` and enter your Site ID.
2. Keep the MCP capability and the D1 binding named `DB`. The Worker relies on Sites to protect access and provide trusted visitor identity headers.
3. Add the following secrets in the Site's **Environment variables** settings.

   | Variable | Purpose |
   | --- | --- |
   | `ZOTERO_API_KEY` | Zotero personal library API key. Grant read access and enable write and notes permissions for the corresponding operations. |
   | `KOOFR_USERNAME` | Koofr account email |
   | `KOOFR_APP_PASSWORD` | Koofr app password |

4. Deploy the build output using the private Sites publishing flow. Check Zotero permissions and the WebDAV folder in the dashboard settings.

The default WebDAV folder is `https://app.koofr.net/dav/Koofr/zotero/`. Use the same folder in the Zotero client. For subscription papers, sign in through your institution in the browser and manually import a copy you have permission to keep. Git ignores personal deployment configuration, generated build files, and PDFs.

## References

- [Zotero Web API v3](https://www.zotero.org/support/dev/web_api/v3/start)
- [Zotero file syncing](https://www.zotero.org/support/sync#file_syncing)
- [Zotero client WebDAV implementation](https://github.com/zotero/zotero/blob/main/chrome/content/zotero/xpcom/storage/webdav.js)
