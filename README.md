# Qoder KY — 体重记录表

一款极简的每日健康打卡 App（Expo / React Native）：打开就是整页表格，记录**体重（斤）**、**早餐 / 午餐 / 晚餐**、**有氧**与**力量**训练，默认展示最近 30 天，并可在主页底部按日期范围查看；底部提供 **主页 / 计算** 两个栏目，计算栏目自上而下为体重趋势图、每日营养素摄入计算与 BMI 计算。支持自动跟随系统深浅外观。无需注册登录，数据仅保存在本机。

## 功能

- **底部栏目**：底部固定“主页 / 计算”两个带线稿图标的栏目（打卡本与身体秤），选中项以绿色图标和文字标识，可随时切换。
- **深浅模式**：自动跟随系统外观，深色模式保持原有深色主题，浅色模式为白底黑字的简洁亮色主题；系统切换深浅外观时界面实时更新。
- **交互与动效**：按钮按压有轻微缩放反馈，历史单元格长按时显示绿色进度线，输入框聚焦与校验错误边框平滑过渡，体重弹窗与日期范围面板分层入场并快速退出，勾选、计算结果与趋势图切换带克制过渡；系统开启“减弱动态效果”时移除位移与缩放，仅保留必要的透明度变化。
- **整页表格**：主页主体是一张整页表格，无标题，表格下方仅保留日期范围入口。
- **日期范围选择**：主页底部提供统一的日期范围入口，默认显示最近 30 天（含今天），最近的一天排在最上面，往下依次是前一天。点击后可选择快捷范围（近 7 / 30 / 90 天、全部记录）、调整最近天数（1–365 天）或通过内置日历自定义起止日期（2000-01-01 至今天）；“全部记录”从今天显示到最早一条记录（忽略未来日期），无记录时仅显示今天；自定义范围若开始晚于结束会自动拉齐另一端。应用后记住上次选择，重新打开后仍保留；取消不会修改当前范围。
- **自动新增当天行**：每天 0 点后（或从后台切回前台时）表格顶部自动出现新一天的空行，日期范围随之更新；更早的历史数据仍保留在本机。
- **表格打卡**：当天点按早餐 / 午餐 / 晚餐 / 有氧 / 力量的格子即可打勾，再点一次取消；历史日期轻点只提示不修改，需长按单元格（显示绿色进度线）才能修改，避免误触。
- **体重记录**：当天点体重格子弹出数字输入框，历史日期需长按体重格子；支持 0.1–999.9 斤、最多输入一位小数，表格统一显示一位小数（如 153.0）；可修改、可清除；弹窗关闭后键盘焦点回到触发它的体重单元格。
- **BMI 计算**：输入身高（50–250 cm，自动保存上次输入值，重新打开后仍保留；键盘“下一项”可直接跳到体重输入框）与体重（0.1–999.9 斤，自动带入最近 30 天内最新一条体重，可手动修改；该 30 天回看窗口不受主页日期范围影响）；手动修改的体重在主页更新最新体重（如第二天录入新体重）后会自动同步为最新值，并清除旧计算结果；校验失败时聚焦对应输入框并显示错误提示，提示区域预留固定高度不推动按钮；按中国成人标准计算 BMI 并显示偏瘦 / 正常 / 超重 / 肥胖体型范围，计算不会修改打卡记录。
- **键盘避让**：键盘弹出时自动隐藏底部栏目栏，并将聚焦的输入框滚动到键盘上方，避免遮挡。
- **每日营养素计算**：自动读取**今天**的体重（1 斤 = 0.5 kg），按输入的每公斤蛋白质、碳水、脂肪目标克数（0–20 g/kg，最多两位小数，默认示例为蛋白质 0.5、碳水 0.8、脂肪 0.6 g/kg）实时计算今日建议摄入克数，结果统一保留一位小数；三个目标输入会各自自动保存上次合法值，重新打开后仍保留，非法中间输入不覆盖，清空某项后恢复默认值；今日未记录体重时提示先到主页记录，保存后自动带入并计算，不修改打卡记录。
- **体重趋势**：计算栏目提供体重折线图，可切换近 7 天 / 近 30 天 / 近 90 天 / 全部时间范围，展示最新体重、较区间首日变化、平均值、最低与最高值；当前选中的时间范围以绿色短刻度线标识，仅读取已记录的体重数据，不修改打卡记录，无记录时显示空状态提示。
- **本地持久化**：打卡记录、计算页身高、每日营养素三个目标值与主页日期范围通过 AsyncStorage 保存在设备本机，重启或刷新后仍在。
- **当天标记**：当天日期以绿色显示，日期左侧带绿色短刻度线。
- **应用图标**：白底、居中体重秤黑色线条线稿，无填充色。

## 截图

| 空表首页 | 体重输入弹窗 | 打卡示例 |
| --- | --- | --- |
| ![空表首页](docs/screenshots/01-home-empty.png) | ![体重输入弹窗](docs/screenshots/02-weight-input.png) | ![打卡示例](docs/screenshots/03-home-filled.png) |

| 每日营养素计算 | BMI 计算 |
| --- | --- |
| ![每日营养素计算](docs/screenshots/05-macro-calc.png) | ![BMI 计算](docs/screenshots/04-bmi-calc.png) |

| 体重趋势（深色） | 体重趋势（浅色） |
| --- | --- |
| ![体重趋势（深色）](docs/screenshots/09-trend.png) | ![体重趋势（浅色）](docs/screenshots/10-light-trend.png) |

| 主页日期范围（深色） | 自定义起止日期日历（深色） | 主页日期范围（浅色） |
| --- | --- | --- |
| ![主页日期范围（深色）](docs/screenshots/11-home-range.png) | ![自定义起止日期日历（深色）](docs/screenshots/12-range-calendar.png) | ![主页日期范围（浅色）](docs/screenshots/13-light-home-range.png) |

| 打卡示例（浅色） | 体重输入弹窗（浅色） | 每日营养素（浅色） |
| --- | --- | --- |
| ![打卡示例（浅色）](docs/screenshots/06-light-home.png) | ![体重输入弹窗（浅色）](docs/screenshots/07-light-weight-modal.png) | ![每日营养素（浅色）](docs/screenshots/08-light-calc.png) |

截图由 `npm run screenshot` 使用测试数据自动生成（手机视口 390×844，深色与浅色模式分别拍摄）。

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
npm test            # 单元测试（日期范围、打卡切换、体重校验、BMI 与体重自动带入、每日营养素、体重趋势与深浅主题等）
npm run screenshot  # 需先运行 npx expo export --platform web --output-dir dist/web；同时检查动效交互、焦点归还与减弱动效
```

重新构建 Web 预览包：`npx expo export --platform web --output-dir dist/web`。

## 产物

- `release/qoder-0.15.0-android.apk`：Android 安装包（release 构建，使用调试签名，可直接安装体验，不用于上架）。
- `release/qoder-0.15.0-web-preview.zip`：Web 预览包（解压后需通过 HTTP 服务打开 `index.html`，例如 `npx serve`）。

Android 安装包通过 GitHub Actions 工作流 `.github/workflows/android-apk.yml` 构建：推送 `v*` 标签或在 Actions 页面手动触发 `Build Android APK`，完成后从该次运行的 `qoder-android-apk` 制品下载；手动触发时填写 `release_tag`（如 `v0.15.0`）会自动把 APK 附加到对应 GitHub Release。

## 技术栈

Expo SDK 58 · React Native 0.88 · TypeScript · @react-native-async-storage/async-storage · react-native-safe-area-context · react-native-svg · expo-system-ui · Vitest · Playwright（Edge）

## 目录结构

```text
App.tsx                           应用入口：加载记录与日期范围，维护“今天”滚动更新，组合主页、计算栏目与体重弹窗
index.ts                          Expo 根组件注册
app.json                          应用元信息与版本号（version 0.15.0），系统外观设为自动
assets/                           白底黑线图标与各平台图标资源
src/config.ts                     默认最近显示天数与 BMI 回看窗口配置（RECENT_DAYS，默认 30）
src/records.ts                    领域纯函数：打卡切换、体重校验与格式化
src/dateRange.ts                  日期范围领域纯函数：快捷范围、最近天数、自定义起止日期校验、持久化格式与日期键生成
src/bmi.ts                        BMI 领域纯函数：身高解析、BMI 计算、中国成人分类与体重自动带入规则
src/macros.ts                     营养素领域纯函数：每公斤目标校验与每日蛋白质/碳水/脂肪计算
src/trend.ts                      体重趋势领域纯函数：时间范围筛选、统计摘要与折线图坐标计算
src/storage.ts                    本地存储（AsyncStorage JSON）：打卡记录、计算页身高、营养素目标与主页日期范围，后续可替换为云端实现
src/theme.ts                      深浅主题颜色令牌与模式解析
src/useTheme.ts                   跟随系统外观的主题 Hook
src/motion.ts                     动效基础模块：时长与缓动、减弱动效检测、按压缩放与输入聚焦边框
src/components/RecordTable.tsx    打卡表格组件
src/components/WeightModal.tsx    体重输入弹窗
src/components/DateRangeBar.tsx   主页底部日期范围入口
src/components/DateRangeModal.tsx 日期范围设置面板：快捷范围、最近天数与自定义起止日期日历
src/components/BmiCalculator.tsx  BMI 计算组件
src/components/MacroCalculator.tsx 每日营养素计算组件
src/components/WeightTrend.tsx    体重趋势折线图组件
src/components/CalcScreen.tsx     计算栏目页面：组合体重趋势、每日营养素与 BMI 计算并统一滚动
src/components/BottomTabs.tsx     底部“主页 / 计算”栏目组件
src/components/TabIcon.tsx        底部栏目线稿图标：打卡本与身体秤
src/records.test.ts               打卡与体重单元测试
src/dateRange.test.ts             日期范围单元测试
src/bmi.test.ts                   BMI 单元测试
src/macros.test.ts                每日营养素单元测试
src/trend.test.ts                 体重趋势单元测试
src/theme.test.ts                 深浅主题单元测试
scripts/screenshot.mjs            浏览器交互检查与截图脚本
docs/screenshots/                 README 截图
```

## 默认显示范围

主页底部“日期范围”可随时调整显示天数；默认显示近 `RECENT_DAYS`（30）天，可在 `src/config.ts` 修改，该值同时作为 BMI 自动带入最新体重的 30 天回看窗口。用户上次选择的日期范围保存在本机，若需恢复默认可在面板中选择“近30天”。

## 数据说明

记录以 `{ "YYYY-MM-DD": { weight, breakfast, lunch, dinner, cardio, strength } }` 的 JSON 形式保存在 AsyncStorage 的 `qoder:records:v1` 键下。表格展示范围由用户选择的日期范围决定，更早的记录不会删除；日期作为主键，后续接入云端时可直接在此基础上做同步。主页日期范围保存在 `qoder:home-range:v1` 键下，取值为 `{ "mode": "recent", "days": 30 }`、`{ "mode": "all" }` 或 `{ "mode": "custom", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD" }`，读取时会按当天日期校验，非法值回退为默认近 30 天。计算页上次输入的合法身高保存在 `qoder:bmi-height:v1` 键下，输入清空时会删除该键。每日营养素三个目标的上次合法输入以 `{ "protein": "0.8", "carbs": "1.2", "fat": "0.5" }` 的形式保存在 `qoder:macro-rates:v1` 键下，单个字段清空时只移除该字段，重新打开后该字段恢复默认值。
