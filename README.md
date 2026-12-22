# ForkLearn

**整门课，对着课件学透。**

ForkLearn 是一款面向高校课程复习与深度学习的本地桌面应用（支持 macOS 与 Windows）：把整门课的课件、讲义、笔记和历年真题直接拖进去，自动生成课程大纲，左侧原版展示课件、右侧同步逐页精讲，支持任意页面左键框选原图提问、划词分叉追问、历年真题自动识别整理与 AI 带图自测。

- 官网与下载：https://forklearn.ythqwq.xyz/
- 问题反馈 / 建议：QQ `69923396` · [GitHub Issues](https://github.com/Ytha2005/forklearn/issues)

![同步精讲界面](site/assets/reading-light.webp)

![真题整理与配图界面](site/assets/exam-light.webp)

---

## 核心特性

- **原件同屏，逐页同步**：支持 PDF、PPT/PPTX、Word（DOC/DOCX）、Markdown、EPUB 与图片整文件夹导入，原版排版完整呈现；右侧滚动精讲时左侧课件平滑同步翻页，点击左侧任意页直跳该页讲解。
- **任意页面框选原图提问**：课件图示、课本例题、扫描手写卷，左键拖框即可单框或多框直发原图提问，识别为习题可一键收入题库。
- **划词分叉，主线不乱**：阅读讲解或问答时随时划词开子分支深挖概念，标为重点或待问，自动汇成按章节组织的知识树与考前速记。
- **真题自动整理与 AI 出题**：历年真题自动识别整理、跨年去重、复杂公式与图示准确还原；支持单选、多选、判断、填空、计算、证明、简答与画图题，并支持按章节或全书生成自测卷与一页考前速记。
- **本地优先，无需二次订阅**：资料、笔记与密钥均保存在本机（macOS 钥匙串 / Windows DPAPI 加密）；支持直连 DeepSeek / OpenAI / Anthropic 及兼容中转 API，也支持复用本机已登录的 Codex、Claude Code、Antigravity。
- **完整课程分享与轻量增量更新**：支持导出单个 `.forklearn` 完整课程包（含原始课件与问答笔记）分享或迁移；内置跨平台（macOS / Windows）免签名增量热更新机制（常规升级仅约 1.7 MB，异常自动回滚）。

---

## 快速开始

### 1. 直接使用桌面客户端
前往官网 https://forklearn.ythqwq.xyz/ 或 [Releases](https://github.com/Ytha2005/forklearn/releases) 下载对应平台安装包：
- **macOS (Apple Silicon)**：`ForkLearn-1.0.0-mac-arm64.dmg`
- **Windows (10/11 x64)**：`ForkLearn-1.0.0-win-x64-setup.exe`

首次打开内置真实高校《计算机组成原理》完整示范课，开箱即可体验同步精讲、划词追问、真题配图、交互自测、考前速记与深色模式。

### 2. 从源码运行与构建

环境要求：Node.js 22.13+

```bash
npm ci
npm run build
npm test
```

- 启动浏览器版（默认监听 `http://127.0.0.1:4817`）：
  ```bash
  npm start
  ```
- 启动 Electron 桌面开发版：
  ```bash
  npm run desktop
  ```
- 构建正式版安装包：
  ```bash
  # macOS (Apple Silicon .dmg)
  npx electron-builder --mac dmg --arm64 --publish never

  # Windows (x64 NSIS .exe)
  npx electron-builder --win nsis --x64 --publish never

  # 生成双端通用增量热更新补丁 (~1.7 MB .flpatch + update.json)
  npm run build:patch
  ```

---

## 反馈与交流

- QQ：`69923396`
- GitHub Issues：https://github.com/Ytha2005/forklearn/issues
- 软件内「设置 → 关于」提供一键导出脱敏诊断日志（不含 API Key、提问内容与本机路径），遇到异常时可附带日志反馈。

---

## 开源协议（非商用免费 / 商用需授权）

本项目采用 **[PolyForm Noncommercial License 1.0.0](LICENSE)** 协议发布：

- **个人学习、学术研究与非商业用途**：免费开源使用、修改与分发。
- **商业用途**：禁止任何形式的未经授权商业使用（包括但不限于售卖、作为商业服务提供、集成至商业产品或企业内部商业运营）。如需商业授权，请联系作者获取付费商业许可：QQ `69923396` / `yth_yth@126.com`。
