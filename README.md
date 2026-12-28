# Qoder KY — 体重记录表

一款极简的每日健康打卡 App（Expo / React Native）：打开就是整页表格，记录最近 30 天的**体重（斤）**、**早餐 / 午餐 / 晚餐**、**有氧**与**力量**训练。无需注册登录，数据仅保存在本机。

## 功能

- **整页表格**：主页只有一张深色表格，无标题、无多余元素。
- **最近一个月滚动窗口**：只显示最近 30 天（含今天），最近的一天排在最上面，往下依次是前一天。
- **自动新增当天行**：每天 0 点后（或从后台切回前台时）表格顶部自动出现新一天的空行，同时滚出 30 天前的旧行；历史数据仍保留在本机。
- **表格打卡**：当天点按早餐 / 午餐 / 晚餐 / 有氧 / 力量的格子即可打勾，再点一次取消；历史日期轻点只提示不修改，需长按单元格才能修改，避免误触。
- **体重记录**：当天点体重格子弹出数字输入框，历史日期需长按体重格子；支持 0.1–999.9、最多一位小数；可修改、可清除。
- **本地持久化**：记录通过 AsyncStorage 保存在设备本机，重启或刷新后仍在。
- **当天高亮**：当天日期以绿色显示。

## 截图

| 空表首页 | 体重输入弹窗 | 打卡示例 |
| --- | --- | --- |
| ![空表首页](docs/screenshots/01-home-empty.png) | ![体重输入弹窗](docs/screenshots/02-weight-input.png) | ![打卡示例](docs/screenshots/03-home-filled.png) |

截图由 `npm run screenshot` 使用测试数据自动生成（手机视口 390×844）。

## 运行

```bash
npm install

# 真机预览：手机安装 Expo Go，与电脑同一 Wi-Fi 下扫描终端二维码
npm start

# 浏览器预览
npm run web
```

## 验证

```bash
npm run typecheck   # TypeScript 类型检查
npm run lint        # ESLint 检查
npm test            # 单元测试（最近日期范围、打卡切换、体重校验等）
npm run screenshot  # 需先运行 npx expo export --platform web --output-dir dist/web
```

重新构建 Web 预览包：`npx expo export --platform web --output-dir dist/web`。

## 产物

- `release/qoder-0.5.1-android.apk`：Android 安装包（release 构建，使用调试签名，可直接安装体验，不用于上架）。
- `release/qoder-0.5.1-web-preview.zip`：Web 预览包（解压后需通过 HTTP 服务打开 `index.html`，例如 `npx serve`）。

Android 安装包通过 GitHub Actions 工作流 `.github/workflows/android-apk.yml` 构建：推送 `v*` 标签或在 Actions 页面手动触发 `Build Android APK`，完成后从该次运行的 `qoder-android-apk` 制品下载；手动触发时填写 `release_tag`（如 `v0.5.1`）会自动把 APK 附加到对应 GitHub Release。

## 技术栈

Expo SDK 58 · React Native 0.88 · TypeScript · @react-native-async-storage/async-storage · react-native-safe-area-context · Vitest · Playwright（Edge）

## 目录结构

```text
App.tsx                     应用入口：加载记录，维护"今天"滚动更新，组合整页表格与体重弹窗
index.ts                    Expo 根组件注册
app.json                    应用元信息与版本号（version 0.5.1）
src/config.ts               表格显示天数配置（RECENT_DAYS，默认 30）
src/records.ts              领域纯函数：最近日期范围、打卡切换、体重校验与格式化
src/storage.ts              本地存储（AsyncStorage JSON），后续可替换为云端实现
src/theme.ts                深色主题颜色令牌
src/components/RecordTable.tsx   打卡表格组件
src/components/WeightModal.tsx   体重输入弹窗
src/records.test.ts         单元测试
scripts/screenshot.mjs      浏览器交互检查与截图脚本
docs/screenshots/           README 截图
```

## 修改显示天数

编辑 `src/config.ts` 中的 `RECENT_DAYS`（默认 30），表格行数会自动更新。

## 数据说明

记录以 `{ "YYYY-MM-DD": { weight, breakfast, lunch, dinner, cardio, strength } }` 的 JSON 形式保存在 AsyncStorage 的 `qoder:records:v1` 键下。表格只展示最近 30 天，更早的记录不会删除；日期作为主键，后续接入云端时可直接在此基础上做同步。
