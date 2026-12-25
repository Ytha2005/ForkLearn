<div align="center">

<img src="desktop/icon.png" width="96" height="96" alt="ForkLearn Logo" />

<h1>ForkLearn</h1>

<p><strong>整门课，对着课件学透。</strong></p>

<p>
  本地优先的 AI 课程复习与树状对话桌面应用<br />
  原版课件同步精讲 · 任意页面框选原图追问 · 往年真题自动整理与出题
</p>

<p>
  <a href="https://github.com/Ytha2005/ForkLearn/releases/latest">
    <img src="https://img.shields.io/github/v/release/Ytha2005/ForkLearn?style=flat-square&color=1f6f52&label=Release" alt="Release" />
  </a>
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-1f2937?style=flat-square" alt="Platforms" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-PolyForm%20Noncommercial%201.0-2563eb?style=flat-square" alt="License" />
  </a>
  <a href="https://github.com/Ytha2005/ForkLearn/stargazers">
    <img src="https://img.shields.io/github/stars/Ytha2005/ForkLearn?style=flat-square&color=d97706" alt="Stars" />
  </a>
  <a href="https://forklearn.ythqwq.xyz">
    <img src="https://img.shields.io/badge/Website-forklearn.ythqwq.xyz-0d9488?style=flat-square" alt="Website" />
  </a>
</p>

<p>
  <a href="#核心特性">核心特性</a> ·
  <a href="#界面实拍">界面实拍</a> ·
  <a href="#下载安装">下载安装</a> ·
  <a href="#模型与格式支持">模型与格式</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#问题反馈">问题反馈</a>
</p>

<p>
  <a href="https://forklearn.ythqwq.xyz/#download">
    <img src="https://img.shields.io/badge/官网高速下载-国内自动选路-1f6f52?style=for-the-badge" alt="官网高速下载" />
  </a>
  &nbsp;
  <a href="https://github.com/Ytha2005/ForkLearn/releases/download/v1.0.10/ForkLearn-1.0.10-mac-arm64.dmg">
    <img src="https://img.shields.io/badge/macOS-Apple%20Silicon%20.dmg-111827?style=for-the-badge&logo=apple&logoColor=white" alt="下载 macOS 版" />
  </a>
  &nbsp;
  <a href="https://github.com/Ytha2005/ForkLearn/releases/download/v1.0.10/ForkLearn-1.0.10-win-x64-setup.exe">
    <img src="https://img.shields.io/badge/Windows-x64%20.exe-2563eb?style=for-the-badge&logo=windows&logoColor=white" alt="下载 Windows 版" />
  </a>
</p>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/assets/reading-dark.webp" />
  <source media="(prefers-color-scheme: light)" srcset="site/assets/reading-light.webp" />
  <img src="site/assets/reading-light.webp" alt="ForkLearn 左原件右精讲同步阅读界面" width="100%" />
</picture>

</div>

<br />

## 核心特性

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>原版课件在左，同步精讲在右</h3>
      整门课的 PDF、PPT、Word、Markdown 一次拖入，自动归类并按原章序生成复习大纲。右侧 AI 严格对照左侧原页逐段精讲，滚动平滑同步，点击引用直达原页，不脱离课件空谈。
    </td>
    <td width="50%" valign="top">
      <h3>任意页面框选原图，分叉追问不打断</h3>
      在课件图示、公式推导或真题大题上直接左键拖拽框选，截取原图发给多模态模型解答；每次追问独立分叉为子节点，随时回到主线，识别为习题可一键收入题库。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>往年真题自动整理与 AI 变式练习</h3>
      自动识别扫描件与拍照试卷，提取题干、还原公式表格与原卷配图并跨年去重；按章节生成针对性变式题与综合模拟卷，错题自动沉淀至复习本与考前速记。
    </td>
    <td width="50%" valign="top">
      <h3>本地优先，开箱即用</h3>
      内置零安装 Office 渲染与离线 PaddleOCR，自带完整示范课程。所有资料、笔记与对话树保存在本机，API Key 经系统钥匙串加密存储。
    </td>
  </tr>
</table>

<br />

## 界面实拍

> 所有界面原生支持浅色 / 深色模式自动切换，以下截图均来自真实课程资料演示。

<table>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="site/assets/branch-dark.webp" />
        <source media="(prefers-color-scheme: light)" srcset="site/assets/branch-light.webp" />
        <img src="site/assets/branch-light.webp" alt="划词与框选分叉追问" width="100%" />
      </picture>
      <sub><b>划词与框选分叉追问</b> · 细节在侧边展开，主线始终清爽</sub>
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="site/assets/exam-dark.webp" />
        <source media="(prefers-color-scheme: light)" srcset="site/assets/exam-light.webp" />
        <img src="site/assets/exam-light.webp" alt="真题整理与原图配图" width="100%" />
      </picture>
      <sub><b>真题整理与原图配图</b> · 自动还原公式、表格与试卷原图</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="site/assets/notebook-dark.webp" />
        <source media="(prefers-color-scheme: light)" srcset="site/assets/notebook-light.webp" />
        <img src="site/assets/notebook-light.webp" alt="错题本与考前速记" width="100%" />
      </picture>
      <sub><b>错题本与考前速记</b> · 标重点、收错题、一键生成速记卡</sub>
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="site/assets/tree-dark.webp" />
        <source media="(prefers-color-scheme: light)" srcset="site/assets/tree-light.webp" />
        <img src="site/assets/tree-light.webp" alt="树状知识脉络" width="100%" />
      </picture>
      <sub><b>树状知识脉络</b> · 跨章节整理所有追问与学习进度</sub>
    </td>
  </tr>
</table>

<br />

## 下载安装

| 平台 | 安装包 | 下载地址 |
| :--- | :--- | :--- |
| **macOS** (Apple Silicon / M 芯片) | `ForkLearn-1.0.11-mac-arm64.dmg` | [官网下载](https://forklearn.ythqwq.xyz/#download) · [GitHub Releases](https://github.com/Ytha2005/ForkLearn/releases/latest) |
| **macOS** (Intel 芯片) | `ForkLearn-1.0.11-mac-x64.dmg` | [官网下载](https://forklearn.ythqwq.xyz/#download) · [GitHub Releases](https://github.com/Ytha2005/ForkLearn/releases/latest) |
| **Windows** (x64) | `ForkLearn-1.0.11-win-x64-setup.exe` | [官网下载](https://forklearn.ythqwq.xyz/#download) · [GitHub Releases](https://github.com/Ytha2005/ForkLearn/releases/latest) |

> [!TIP]
> - 桌面版内置**跨平台增量热更新**（常规更新仅需约 1.7 MB，自动校验 SHA-256 并在异常时回滚），可在「设置 → 关于」一键升级。
> - 下载与首次安装如遇到拦截或未公证提示：浏览器下载时点击「保留 / 信任此文件」；macOS 拖入「应用程序」后在终端运行一次 `xattr -cr /Applications/ForkLearn.app` 即可打开；Windows 在 SmartScreen 弹窗中点击「更多信息 → 仍要运行」。

<br />

## 模型与格式支持

| 能力 | 支持范围 |
| :--- | :--- |
| **课程资料** | `PDF` · `PPT / PPTX` · `DOC / DOCX` · `Markdown` · `EPUB` · `TXT` · `图片 / 扫描件` |
| **文档引擎** | 内置零安装 Office 原版转 PDF 渲染（兼容本机 LibreOffice / Office / WPS）与离线 PaddleOCR |
| **API Key 直连** | `DeepSeek` · `OpenAI` · `Anthropic` · 任意兼容中转（`Chat Completions` / `Responses` / `Messages`） |
| **本机订阅复用** | 自动发现并复用本机已登录的 `Codex` · `Claude Code` · `Antigravity` |
| **导出与迁移** | 整门课打包导出 `.forklearn` 课程包一键恢复，或导出结构化 Markdown 笔记 |
| **隐私与安全** | 数据全程留存本机；API Key 经 macOS Keychain / Windows DPAPI 加密；本地服务仅绑定 `127.0.0.1` |

<br />

## 快速开始

需要 **Node.js 22.13+**。

```bash
git clone https://github.com/Ytha2005/ForkLearn.git
cd ForkLearn
npm ci
npm run desktop
```

如需在浏览器中直接运行（`http://127.0.0.1:4817`）：

```bash
npm start
```

<details>
<summary><b>打包桌面安装包与增量补丁</b></summary>

```bash
# 运行全部单元测试
npm test

# 构建前端资源
npm run build

# 打包 macOS 安装镜象 (Apple Silicon)
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dmg --arm64 --publish never

# 打包 Windows 安装程序 (x64)
npx electron-builder --win nsis --x64 --publish never

# 生成跨平台增量热更新补丁 (.flpatch + update.json)
npm run build:patch
```

</details>

<br />

## 问题反馈

遇到问题或有功能建议，欢迎直接提交 [GitHub Issue](https://github.com/Ytha2005/ForkLearn/issues)，或联系反馈 QQ：**`69923396`**。

## 开源协议

本项目基于 [PolyForm Noncommercial License 1.0.0](LICENSE) 发布，个人学习、教学与学术研究等非商业用途可免费使用与修改。
