// 截图验证脚本：启动本地静态服务器加载 dist/web（仅内部验证用），用本机 Edge 以手机视口验证五个栏目（主页 / 饮食 / 食物 / 计算 / 我的）、左右滑动切换与状态保留、应用内更新（模拟更新清单）、数据导出导入与清空、录入与持久化流程并输出截图到 docs/screenshots。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist', 'web');
const outDir = path.join(root, 'docs', 'screenshots');
const port = 4173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, `http://127.0.0.1:${port}`).pathname);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = path.normalize(path.join(distDir, rel));
  if (!filePath.startsWith(distDir)) {
    res.writeHead(403);
    res.end();
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] ?? 'application/octet-stream' });
    res.end(data);
  });
});

function assert(condition, message) {
  if (!condition) throw new Error(`断言失败: ${message}`);
}

// 与表格一致的本地日期键（YYYY-MM-DD），offset 为相对今天的天数
const pad2 = (value) => String(value).padStart(2, '0');
const keyOfDay = (offset) => {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};
const today = keyOfDay(0);
const yesterday = keyOfDay(-1);
const twoDaysAgo = keyOfDay(-2);
const threeDaysAgo = keyOfDay(-3);
const fourDaysAgo = keyOfDay(-4);
const fiveDaysAgo = keyOfDay(-5);
const sixDaysAgo = keyOfDay(-6);
const outOfRange = keyOfDay(-30);

// 更新清单在测试中全部由路由拦截返回，避免访问 GitHub；默认清单与当前版本一致（已是最新版本）
const CORS_HEADERS = { 'access-control-allow-origin': '*' };
const latestManifest = {
  schema: 1,
  version: '0.30.3',
  versionCode: 7,
  publishedAt: '2027-01-02T00:00:00.000Z',
  apkSize: 74000000,
  sha256: 'a'.repeat(64),
  changelog: ['支持栏目页面跟手左右滑动，松手平滑切换或回弹', '新增应用内检查更新与 APK 安装引导'],
  urls: [
    'https://github.com/joah9806/qoder-weight-record/releases/download/v0.30.3/qoder-0.30.3-android.apk',
  ],
};
const availableManifest = {
  schema: 1,
  version: '0.31.0',
  versionCode: 8,
  publishedAt: '2027-01-10T00:00:00.000Z',
  apkSize: 73400320,
  sha256: 'b'.repeat(64),
  changelog: [
    '新增左右滑动切换主页、饮食、食物、计算与我的栏目',
    '优化更新弹窗的下载进度与校验提示',
    '修复已知问题并提升稳定性',
  ],
  urls: [
    'https://github.com/joah9806/qoder-weight-record/releases/download/v0.31.0/qoder-0.31.0-android.apk',
  ],
};
const fulfillJson = (route, body, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  });
const mockUpdateManifestRoute = (targetContext, manifest = latestManifest) =>
  targetContext.route('**/latest.json*', (route) => fulfillJson(route, manifest));

await fs.promises.mkdir(outDir, { recursive: true });
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

const browser = await chromium.launch({ channel: 'msedge', headless: true });
let failed = false;

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    colorScheme: 'dark',
  });
  await mockUpdateManifestRoute(context);
  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  const cell = (dateKey, field) => page.getByTestId(`cell-${dateKey}-${field}`);
  const cellText = async (dateKey, field) => (await cell(dateKey, field).textContent()) ?? '';
  const waitForCellText = async (dateKey, field, expected) => {
    const targetId = `cell-${dateKey}-${field}`;
    try {
      await page.waitForFunction(
        ({ id, text }) => {
          const el = document.querySelector(`[data-testid="${id}"]`);
          return el !== null && (el.textContent ?? '') === text;
        },
        { id: targetId, text: expected },
        { timeout: 3000 },
      );
    } catch {
      throw new Error(
        `断言失败: ${dateKey} ${field} 应显示为 "${expected}"，实际为 "${await cellText(dateKey, field)}"`,
      );
    }
  };
  const styleOf = (locator, property) =>
    locator.evaluate((el, prop) => window.getComputedStyle(el).getPropertyValue(prop), property);
  const tabOverlayOpacity = async (targetPage, key) =>
    Number(await styleOf(targetPage.getByTestId(`tab-icon-active-${key}`), 'opacity'));
  const tabIconScale = (targetPage, key) =>
    targetPage.getByTestId(`tab-icon-scale-${key}`).evaluate((el) => {
      const match = /^matrix\(([^,]+)/.exec(window.getComputedStyle(el).transform);
      return match ? Number(match[1]) : 1;
    });
  const tabLabelColor = (targetPage, key) =>
    styleOf(targetPage.getByTestId(`tab-label-${key}`), 'color');
  const longPress = async (locator) => {
    const box = await locator.boundingBox();
    assert(box !== null, '长按目标应可见');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
  };
  // 当天点按修改；历史日期必须长按修改
  const modifyCell = (dateKey, field) =>
    dateKey === today ? cell(dateKey, field).click() : longPress(cell(dateKey, field));
  const scrollCardToTopOn = async (targetPage, testId, bottomPadding = 72) => {
    await targetPage.evaluate(
      ({ id, padding }) => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        const card = document.querySelector(`[data-testid="${id}"]`);
        let node = card?.parentElement ?? null;
        while (node && card) {
          const style = window.getComputedStyle(node);
          if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) {
            const cardTop =
              card.getBoundingClientRect().top - node.getBoundingClientRect().top + node.scrollTop;
            node.style.paddingBottom = `${padding}px`;
            node.scrollTop = Math.max(0, cardTop - 8);
            break;
          }
          node = node.parentElement;
        }
      },
      { id: testId, padding: bottomPadding },
    );
    await targetPage.waitForTimeout(250);
  };
  const scrollCardToTop = (testId, bottomPadding = 72) =>
    scrollCardToTopOn(page, testId, bottomPadding);
  const selectCalcFeatureOn = async (targetPage, key) => {
    const testId = `calc-feature-${key}`;
    await targetPage.getByTestId(testId).click();
    await targetPage.waitForFunction(
      (id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-selected') === 'true',
      testId,
      { timeout: 3000 },
    );
  };
  const selectCalcFeature = (key) => selectCalcFeatureOn(page, key);
  const selectDietFeatureOn = async (targetPage, key) => {
    const testId = `diet-feature-${key}`;
    await targetPage.getByTestId(testId).click();
    await targetPage.waitForFunction(
      (id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-selected') === 'true',
      testId,
      { timeout: 3000 },
    );
  };
  const selectDietFeature = (key) => selectDietFeatureOn(page, key);

  // 1. 首屏加载：主页为整页表格，无标题与页脚，底部有主页/饮食/食物/计算/我的五栏；今天排在最上面，且不显示一个月前的日期
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await cell(today, 'weight').waitFor({ state: 'visible', timeout: 15000 });
  const appRoot = page.getByTestId('app-root');
  assert(
    (await styleOf(appRoot, 'background-color')) === 'rgb(13, 19, 16)',
    '深色模式页面背景应为深色',
  );
  assert(
    (await styleOf(page.getByText('体重', { exact: true }), 'color')) === 'rgb(147, 165, 154)',
    '深色模式文字应使用深色主题色',
  );
  assert((await page.getByText('体重记录表').count()) === 0, '主页不应显示标题');
  assert((await page.getByText(/Qoder v/).count()) === 0, '主页不应显示页脚');
  assert((await page.getByText('体重', { exact: true }).count()) === 1, '表头应显示“体重”');
  assert(
    (await page.getByText('体重（斤）', { exact: true }).filter({ visible: true }).count()) === 0,
    '表头不应显示“斤”',
  );
  assert((await cellText(today, 'breakfast')) === '', '今天早餐应为空白');
  const foodTab = page.getByTestId('tab-food');
  const homeTab = page.getByTestId('tab-home');
  const dietTab = page.getByTestId('tab-diet');
  const calcTab = page.getByTestId('tab-calc');
  const mineTab = page.getByTestId('tab-mine');
  assert(
    (await homeTab.isVisible()) &&
      (await dietTab.isVisible()) &&
      (await foodTab.isVisible()) &&
      (await calcTab.isVisible()) &&
      (await mineTab.isVisible()),
    '底部应显示“主页”“饮食”“食物”“计算”“我的”五个栏目',
  );
  assert(((await homeTab.textContent()) ?? '').includes('主页'), '第一栏应为“主页”');
  assert(((await dietTab.textContent()) ?? '').includes('饮食'), '第二栏应为“饮食”');
  assert(((await foodTab.textContent()) ?? '').includes('食物'), '第三栏应为“食物”');
  assert(((await calcTab.textContent()) ?? '').includes('计算'), '第四栏应为“计算”');
  assert(((await mineTab.textContent()) ?? '').includes('我的'), '第五栏应为“我的”');
  const homeTabBox = await homeTab.boundingBox();
  const dietTabBox = await dietTab.boundingBox();
  const foodTabBox = await foodTab.boundingBox();
  const calcTabBox = await calcTab.boundingBox();
  const mineTabBox = await mineTab.boundingBox();
  assert(
    homeTabBox !== null &&
      dietTabBox !== null &&
      foodTabBox !== null &&
      calcTabBox !== null &&
      mineTabBox !== null &&
      homeTabBox.x < dietTabBox.x &&
      dietTabBox.x < foodTabBox.x &&
      foodTabBox.x < calcTabBox.x &&
      calcTabBox.x < mineTabBox.x,
    '底部栏目顺序应为主页、饮食、食物、计算、我的',
  );
  assert((await homeTab.getAttribute('aria-selected')) === 'true', '默认应选中主页栏目');
  assert((await page.getByTestId('tab-indicator').count()) === 0, '栏目上方不应显示选中横杆');
  assert(
    (await page.getByTestId('tab-icon-home').isVisible()) &&
      (await page.getByTestId('tab-icon-diet').isVisible()) &&
      (await page.getByTestId('tab-icon-food').isVisible()) &&
      (await page.getByTestId('tab-icon-calc').isVisible()) &&
      (await page.getByTestId('tab-icon-mine').isVisible()),
    '主页、饮食、食物、计算和我的栏目应显示图标',
  );
  assert((await tabOverlayOpacity(page, 'home')) === 1, '默认主页图标高亮层应完全显示');
  assert(
    (
      await Promise.all(
        ['diet', 'food', 'calc', 'mine'].map((key) => tabOverlayOpacity(page, key)),
      )
    ).every((opacity) => opacity === 0),
    '未选中栏目图标高亮层应隐藏',
  );
  assert(
    Math.abs((await tabIconScale(page, 'home')) - 1.1) < 0.01 &&
      Math.abs((await tabIconScale(page, 'diet')) - 1) < 0.01,
    '默认仅主页图标略微放大，其余图标保持原始大小',
  );
  assert(
    (await tabLabelColor(page, 'home')) === 'rgb(88, 214, 141)' &&
      (await tabLabelColor(page, 'diet')) === 'rgb(147, 165, 154)',
    '默认主页文字应使用强调色，未选中栏目文字应使用弱化色',
  );
  const todayBox = await cell(today, 'weight').boundingBox();
  const yesterdayBox = await cell(yesterday, 'weight').boundingBox();
  assert(
    todayBox !== null && yesterdayBox !== null && todayBox.y < yesterdayBox.y,
    '最近的一天应排在最上面',
  );
  assert(
    homeTabBox !== null && Math.abs(homeTabBox.y + homeTabBox.height - 844) < 10,
    '栏目栏应固定在页面底部',
  );
  assert((await cell(outOfRange, 'weight').count()) === 0, '超过最近一个月的日期不应显示');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, '01-home-empty.png') });
  console.log(`✓ 首屏加载：今天 ${today} 在最上面，空表状态与底部五栏栏目正确`);

  // 1.1 计算栏目顶部功能按钮：体重趋势 / 每日营养素 / BMI 计算，默认显示体重趋势，仅当前功能可见
  await calcTab.click();
  const calcFeatureBar = page.getByTestId('calc-feature-bar');
  await calcFeatureBar.waitFor({ state: 'visible' });
  const earlyFeatureCards = {
    trend: page.getByTestId('trend-card'),
    macro: page.getByTestId('macro-card'),
    bmi: page.getByTestId('bmi-card'),
  };
  const calcFeatureItems = [
    { key: 'trend', label: '体重趋势', titleId: 'trend-title' },
    { key: 'macro', label: '每日营养素', titleId: 'macro-title' },
    { key: 'bmi', label: 'BMI 计算', titleId: 'bmi-title' },
  ];
  await earlyFeatureCards.trend.waitFor({ state: 'visible' });
  await page.getByTestId('trend-empty').waitFor({ state: 'visible' });
  const featureBarBox = await calcFeatureBar.boundingBox();
  const earlyTrendBox = await earlyFeatureCards.trend.boundingBox();
  assert(
    featureBarBox !== null && earlyTrendBox !== null && featureBarBox.y < earlyTrendBox.y,
    '功能切换按钮应位于计算页最顶部、当前功能卡片上方',
  );
  let previousFeatureRight = -Infinity;
  for (const item of calcFeatureItems) {
    const button = page.getByTestId(`calc-feature-${item.key}`);
    assert(await button.isVisible(), `顶部应显示“${item.label}”切换按钮`);
    assert(((await button.textContent()) ?? '').includes(item.label), `切换按钮应显示“${item.label}”`);
    const buttonBox = await button.boundingBox();
    assert(
      buttonBox !== null &&
        featureBarBox !== null &&
        Math.abs(buttonBox.y - featureBarBox.y) < 1 &&
        buttonBox.x >= previousFeatureRight,
      '三个功能按钮应在同一行从左到右排列',
    );
    previousFeatureRight = (buttonBox?.x ?? 0) + (buttonBox?.width ?? 0);
    assert(
      (await button.getAttribute('aria-selected')) === (item.key === 'trend' ? 'true' : 'false'),
      `默认应仅选中体重趋势，“${item.label}”未选中`,
    );
  }
  assert(
    (await earlyFeatureCards.trend.isVisible()) &&
      !(await earlyFeatureCards.macro.isVisible()) &&
      !(await earlyFeatureCards.bmi.isVisible()),
    '默认仅显示体重趋势，每日营养素与 BMI 计算应隐藏',
  );
  assert(
    ((await page.getByTestId('trend-empty').textContent()) ?? '').includes('暂无体重记录'),
    '无体重记录时趋势应提示暂无记录',
  );
  assert(
    (await page.getByTestId('trend-range-30d').getAttribute('aria-selected')) === 'true',
    '体重趋势默认应选择近30天',
  );
  assert((await page.getByTestId('trend-chart').count()) === 0, '空数据时不应渲染趋势图');

  // 点击顶部按钮仅切换当前功能，按钮保持在卡片上方，三个卡片标题均水平居中
  for (const item of calcFeatureItems) {
    if (item.key !== 'trend') {
      await selectCalcFeature(item.key);
    }
    const activeCard = earlyFeatureCards[item.key];
    await activeCard.waitFor({ state: 'visible' });
    assert(
      (await page.getByTestId(`calc-feature-${item.key}`).getAttribute('aria-selected')) === 'true',
      `点击后应选中“${item.label}”`,
    );
    for (const other of calcFeatureItems) {
      if (other.key === item.key) continue;
      assert(
        !(await earlyFeatureCards[other.key].isVisible()),
        `选中“${item.label}”时不应显示“${other.label}”`,
      );
      assert(
        (await page.getByTestId(`calc-feature-${other.key}`).getAttribute('aria-selected')) === 'false',
        `选中“${item.label}”时“${other.label}”按钮应取消选中`,
      );
    }
    const activeCardBox = await activeCard.boundingBox();
    assert(
      activeCardBox !== null && featureBarBox !== null && activeCardBox.y > featureBarBox.y,
      `选中“${item.label}”后功能按钮仍应位于卡片上方`,
    );
    const titleCenter = await page.evaluate(
      ({ titleId, cardId }) => {
        const title = document.querySelector(`[data-testid="${titleId}"]`);
        const card = document.querySelector(`[data-testid="${cardId}"]`);
        if (!title || !card) return null;
        const range = document.createRange();
        range.selectNodeContents(title);
        const textRect = range.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();
        return {
          textAlign: window.getComputedStyle(title).getPropertyValue('text-align'),
          textCenter: textRect.left + textRect.width / 2,
          cardCenter: cardRect.left + cardRect.width / 2,
        };
      },
      { titleId: item.titleId, cardId: `${item.key}-card` },
    );
    assert(titleCenter !== null, `“${item.label}”标题与卡片应存在`);
    assert(titleCenter.textAlign === 'center', `${item.titleId} 标题应设置居中样式`);
    assert(
      Math.abs(titleCenter.textCenter - titleCenter.cardCenter) < 3,
      `${item.titleId} 标题文字应在卡片内水平居中`,
    );
  }
  await selectCalcFeature('trend');
  await earlyFeatureCards.trend.waitFor({ state: 'visible' });
  await homeTab.click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  console.log('✓ 计算栏目顶部按钮切换体重趋势 / 每日营养素 / BMI 计算，仅显示当前功能，三个标题居中，趋势空状态正常');

  // 2. 打卡切换（开 → 关 → 开）
  await cell(today, 'breakfast').click();
  await waitForCellText(today, 'breakfast', '✓');
  await cell(today, 'breakfast').click();
  await waitForCellText(today, 'breakfast', '');
  await cell(today, 'breakfast').click();
  await waitForCellText(today, 'breakfast', '✓');
  console.log('✓ 单元格打卡切换正常');

  // 2.1 历史日期轻点不修改，长按进度线伸展且松手回落，长按才可修改
  assert(
    (await page.getByTestId(`cell-${today}-breakfast-hold`).count()) === 0,
    '当天单元格不应显示长按进度条',
  );
  const historyHoldBar = page.getByTestId(`cell-${yesterday}-breakfast-hold`);
  assert((await historyHoldBar.count()) === 1, '历史单元格应包含长按进度条');
  const historyCellBox = await cell(yesterday, 'breakfast').boundingBox();
  assert(historyCellBox !== null, '历史早餐单元格应可见');
  await page.mouse.move(
    historyCellBox.x + historyCellBox.width / 2,
    historyCellBox.y + historyCellBox.height / 2,
  );
  await page.mouse.down();
  await page.waitForTimeout(200);
  const holdTransform = await styleOf(historyHoldBar, 'transform');
  const holdScaleX = (() => {
    const matrix = holdTransform.match(/matrix\(([^)]+)\)/);
    if (matrix) return Number(matrix[1].split(',')[0]);
    const scale = holdTransform.match(/scaleX\(([^)]+)\)/);
    if (scale) return Number(scale[1]);
    return holdTransform === 'none' ? 1 : 0;
  })();
  assert(holdScaleX > 0.05, '按住历史单元格时进度条应伸展');
  await page.mouse.up();
  await page.waitForTimeout(240);
  const resetTransform = await styleOf(historyHoldBar, 'transform');
  assert(
    resetTransform === 'none' ||
      resetTransform.startsWith('matrix(0') ||
      resetTransform.startsWith('scaleX(0'),
    '松手后长按进度条应回落',
  );
  await cell(yesterday, 'breakfast').click();
  assert((await cellText(yesterday, 'breakfast')) === '', '轻点历史打卡不应修改');
  await page.getByTestId('history-long-press-hint').waitFor({ state: 'visible' });
  await page.getByTestId('history-long-press-hint').waitFor({ state: 'hidden', timeout: 4000 });
  await longPress(cell(yesterday, 'breakfast'));
  await waitForCellText(yesterday, 'breakfast', '✓');
  await longPress(cell(yesterday, 'breakfast'));
  await waitForCellText(yesterday, 'breakfast', '');
  await cell(twoDaysAgo, 'weight').click();
  await page.waitForTimeout(150);
  assert((await page.getByTestId('weight-input').count()) === 0, '轻点历史体重不应打开输入框');
  await page.getByTestId('history-long-press-hint').waitFor({ state: 'visible' });
  await page.getByTestId('history-long-press-hint').waitFor({ state: 'hidden', timeout: 4000 });
  console.log('✓ 历史记录轻点不修改，长按才可修改');

  // 3. 体重弹窗：非法输入提示 → 合法输入保存
  await cell(today, 'weight').click();
  await page.getByTestId('weight-input').waitFor({ state: 'visible' });
  await page.getByTestId('weight-input').fill('abc');
  await page.getByTestId('weight-save').click();
  await page.getByText('请输入 0.1 - 999.9 之间的体重，可保留一位小数').waitFor();
  await page.getByTestId('weight-input').fill('152.6');
  await page.waitForTimeout(320);
  await page.screenshot({ path: path.join(outDir, '02-weight-input.png') });
  await page.getByTestId('weight-save').click();
  await page.getByTestId('weight-input').waitFor({ state: 'hidden' });
  await waitForCellText(today, 'weight', '152.6');
  await page.waitForFunction(
    (id) => document.activeElement?.getAttribute('data-testid') === id,
    `cell-${today}-weight`,
    { timeout: 1500 },
  );
  console.log('✓ 体重输入校验与保存正常，弹窗关闭后焦点回到体重单元格');

  // 4. 填充几行示例数据（测试数据）；今天早餐已在第 2 步打勾
  const sample = [
    { date: today, meals: ['lunch', 'dinner'], cardio: true, strength: false },
    { date: yesterday, meals: ['breakfast', 'lunch', 'dinner'], cardio: false, strength: true },
    { date: twoDaysAgo, meals: ['breakfast', 'lunch'], cardio: true, strength: true },
  ];
  for (const item of sample) {
    for (const field of item.meals) {
      await modifyCell(item.date, field);
      await waitForCellText(item.date, field, '✓');
    }
    if (item.cardio) {
      await modifyCell(item.date, 'cardio');
      await waitForCellText(item.date, 'cardio', '✓');
    }
    if (item.strength) {
      await modifyCell(item.date, 'strength');
      await waitForCellText(item.date, 'strength', '✓');
    }
  }
  for (const [date, weight] of [
    [yesterday, '152.1'],
    [twoDaysAgo, '151.8'],
  ]) {
    await modifyCell(date, 'weight');
    await page.getByTestId('weight-input').fill(weight);
    await page.getByTestId('weight-save').click();
    await page.getByTestId('weight-input').waitFor({ state: 'hidden' });
    await waitForCellText(date, 'weight', weight);
  }
  await page.waitForTimeout(320);
  await page.screenshot({ path: path.join(outDir, '03-home-filled.png') });
  console.log('✓ 示例数据填充完成并已截图');

  // 5. 刷新后数据仍在（本地持久化）
  await page.reload({ waitUntil: 'networkidle' });
  await cell(today, 'weight').waitFor({ state: 'visible' });
  assert((await cellText(today, 'weight')) === '152.6', '刷新后体重应保留');
  assert((await cellText(today, 'breakfast')) === '✓', '刷新后早餐打卡应保留');
  assert((await cellText(twoDaysAgo, 'strength')) === '✓', '刷新后力量打卡应保留');
  console.log('✓ 刷新后本地数据保持不变');

  // 6. 取消不修改、清除体重
  await modifyCell(twoDaysAgo, 'weight');
  await page.getByTestId('weight-input').waitFor({ state: 'visible' });
  await page.getByTestId('weight-cancel').click();
  await page.getByTestId('weight-input').waitFor({ state: 'hidden' });
  assert((await cellText(twoDaysAgo, 'weight')) === '151.8', '取消后体重不应改变');

  await modifyCell(twoDaysAgo, 'weight');
  await page.getByTestId('weight-clear').click();
  await page.getByTestId('weight-input').waitFor({ state: 'hidden' });
  assert((await cellText(twoDaysAgo, 'weight')) === '', '清除后体重应为空');
  assert((await cellText(twoDaysAgo, 'cardio')) === '✓', '清除体重不应影响当天打卡');
  console.log('✓ 取消/清除体重行为正常');

  // 7. 计算栏目：BMI 实时计算、自动带入最新体重、输入校验、栏目切换与数据隔离
  await calcTab.click();
  await selectCalcFeature('bmi');
  await page.getByTestId('bmi-height-input').waitFor({ state: 'visible' });
  assert((await calcTab.getAttribute('aria-selected')) === 'true', '点击后应选中计算栏目');
  assert((await homeTab.getAttribute('aria-selected')) === 'false', '主页栏目应取消选中');
  assert((await page.getByTestId('bmi-calculate').count()) === 0, 'BMI 计算不应显示计算按钮');
  assert(
    (await page.getByTestId('bmi-weight-input').inputValue()) === '152.6',
    '应自动带入最近一条体重 152.6 斤',
  );
  assert((await page.getByTestId('bmi-result').count()) === 0, '身高为空时不应展示结果');
  assert((await page.getByTestId('bmi-error').count()) === 0, '身高为空时不应显示错误提示');

  await page.getByTestId('bmi-height-input').fill('abc');
  assert((await page.getByTestId('bmi-error').count()) === 0, '输入过程中间值不应立即报错');
  await page.getByTestId('bmi-height-input').blur();
  await page.getByTestId('bmi-error').waitFor({ state: 'visible' });
  assert(
    ((await page.getByTestId('bmi-error').textContent()) ?? '').includes('50 - 250 cm'),
    '身高失焦后仍非法应显示身高错误提示',
  );
  assert((await page.getByTestId('bmi-result').count()) === 0, '身高无效时不应展示结果');
  await page.waitForTimeout(180);
  assert(
    (await styleOf(page.getByTestId('bmi-height-input').locator('..'), 'border-top-color')) ===
      'rgb(229, 128, 111)',
    '身高校验失败后输入框边框应显示错误色',
  );

  await page.getByTestId('bmi-height-input').fill('175');
  await page.getByTestId('bmi-result').waitFor({ state: 'visible' });
  assert((await page.getByTestId('bmi-error').count()) === 0, '合法身高不应显示错误提示');
  assert((await page.getByTestId('bmi-value').textContent()) === '24.9', '175cm/152.6斤应为 BMI 24.9');
  assert((await page.getByTestId('bmi-category').textContent()) === '超重', 'BMI 24.9 应分类为超重');

  await page.getByTestId('bmi-weight-input').fill('1000');
  await page.getByTestId('bmi-result').waitFor({ state: 'detached' });
  await page.getByTestId('bmi-weight-input').blur();
  await page.getByTestId('bmi-error').waitFor({ state: 'visible' });
  assert(
    ((await page.getByTestId('bmi-error').textContent()) ?? '').includes('0.1 - 999.9 斤'),
    '体重失焦后仍非法应显示体重错误提示',
  );
  await page.waitForTimeout(180);
  assert(
    (await styleOf(page.getByTestId('bmi-weight-input').locator('..'), 'border-top-color')) ===
      'rgb(229, 128, 111)',
    '体重校验失败后输入框边框应显示错误色',
  );
  assert((await page.getByTestId('bmi-result').count()) === 0, '体重无效时不应展示结果');

  // 重新载入以验证身高持久化、自动计算并拍摄截图
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('tab-calc').waitFor({ state: 'visible' });
  await page.getByTestId('tab-calc').click();
  await selectCalcFeature('bmi');
  await page.getByTestId('bmi-height-input').waitFor({ state: 'visible' });
  await page.waitForFunction(
    () => document.querySelector('[data-testid="bmi-height-input"]')?.value === '175',
    undefined,
    { timeout: 5000 },
  );
  assert(
    (await page.getByTestId('bmi-height-input').inputValue()) === '175',
    '刷新后应恢复上次输入的身高 175',
  );
  await page.getByTestId('bmi-result').waitFor({ state: 'visible' });
  assert(
    (await page.getByTestId('bmi-value').textContent()) === '24.9',
    '刷新后无需点击应按身高与自动体重直接显示 BMI 24.9',
  );
  await scrollCardToTop('bmi-card', 420);
  await page.getByTestId('bmi-height-input').click();
  await page.waitForFunction(
    () => {
      const frame = document.querySelector('[data-testid="bmi-height-input"]')?.parentElement;
      return (
        frame !== null &&
        window.getComputedStyle(frame).getPropertyValue('border-top-color') === 'rgb(88, 214, 141)'
      );
    },
    undefined,
    { timeout: 1500 },
  );
  assert(
    (await styleOf(page.getByTestId('bmi-height-input').locator('..'), 'border-top-color')) ===
      'rgb(88, 214, 141)',
    '输入框聚焦后边框应显示强调色',
  );
  await page.getByTestId('bmi-height-input').fill('180');
  await page.waitForFunction(
    () => document.querySelector('[data-testid="bmi-value"]')?.textContent === '23.5',
    undefined,
    { timeout: 1500 },
  );
  assert((await page.getByTestId('bmi-value').textContent()) === '23.5', '180cm/152.6斤应为 BMI 23.5');
  assert((await page.getByTestId('bmi-category').textContent()) === '正常', 'BMI 23.5 应分类为正常');
  await page.waitForTimeout(320);
  await scrollCardToTop('bmi-card', 420);
  await page.screenshot({ path: path.join(outDir, '04-bmi-calc.png') });

  await page.getByTestId('tab-home').click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  assert((await cellText(today, 'weight')) === '152.6', 'BMI 计算不应修改主页记录');
  await page.getByTestId('tab-calc').click();
  assert(
    (await page.getByTestId('calc-feature-bmi').getAttribute('aria-selected')) === 'true',
    '切回计算栏目后应保留当前选中的 BMI 计算',
  );
  await page.getByTestId('bmi-result').waitFor({ state: 'visible' });
  assert((await page.getByTestId('bmi-height-input').inputValue()) === '180', '切换栏目后应保留计算输入');
  console.log('✓ BMI 计算直接实时显示结果、自动带入最新体重、输入校验与栏目切换正常');

  // 8. 每日营养素：自动读取今日体重，按每公斤目标克数实时计算蛋白质、碳水与脂肪，并换算常见食物份数
  await selectCalcFeature('macro');
  await page.getByTestId('macro-card').waitFor({ state: 'visible' });
  const macroEquivalentText = async (key) =>
    ((await page.getByTestId(`macro-${key}-equivalent`).textContent()) ?? '').trim();
  assert((await page.getByTestId('macro-today-weight').count()) === 0, '每日营养素不应再显示今日体重卡片');
  assert(
    !(((await page.getByTestId('macro-card').textContent()) ?? '').includes('今日体重')),
    '每日营养素卡片内不应出现今日体重文案',
  );
  assert((await page.getByTestId('macro-protein-input').inputValue()) === '0.5', '蛋白质默认应为 0.5 g/kg');
  assert((await page.getByTestId('macro-carbs-input').inputValue()) === '0.8', '碳水默认应为 0.8 g/kg');
  assert((await page.getByTestId('macro-fat-input').inputValue()) === '0.6', '脂肪默认应为 0.6 g/kg');
  assert(
    ((await page.getByTestId('macro-protein').textContent()) ?? '').includes('38.2'),
    '152.6 斤 × 0.5 g/kg 蛋白质应为 38.2 g',
  );
  assert(
    ((await page.getByTestId('macro-carbs').textContent()) ?? '').includes('61.0'),
    '152.6 斤 × 0.8 g/kg 碳水应为 61.0 g',
  );
  assert(
    ((await page.getByTestId('macro-fat').textContent()) ?? '').includes('45.8'),
    '152.6 斤 × 0.6 g/kg 脂肪应为 45.8 g',
  );
  assert(
    (await macroEquivalentText('protein')) === '≈ 6.4 个鸡蛋（6 g/个）',
    '38.2 g 蛋白质按每个 6 g 应换算为约 6.4 个鸡蛋',
  );
  assert(
    (await macroEquivalentText('carbs')) === '≈ 1.6 碗米饭（39 g/碗）',
    '61.0 g 碳水按每碗 39 g 应换算为约 1.6 碗米饭',
  );
  assert(
    (await macroEquivalentText('fat')) === '≈ 4.6 汤匙食用油（10 g/汤匙）',
    '45.8 g 脂肪按每汤匙 10 g 应换算为约 4.6 汤匙食用油',
  );

  await page.getByTestId('macro-carbs-input').fill('1');
  assert(
    ((await page.getByTestId('macro-carbs').textContent()) ?? '').includes('76.3'),
    '碳水改为 1 g/kg 后应实时更新为 76.3 g',
  );
  assert(
    (await macroEquivalentText('carbs')) === '≈ 2.0 碗米饭（39 g/碗）',
    '碳水改为 1 g/kg 后食物换算应实时更新为约 2.0 碗米饭',
  );
  await page.getByTestId('macro-carbs-input').fill('25');
  await page.getByText('请输入 0 - 20 之间的每公斤克数，可保留两位小数').waitFor();
  assert((await page.getByTestId('macro-result').count()) === 0, '目标克数无效时不应展示营养素结果');
  assert((await page.getByTestId('macro-protein-equivalent').count()) === 0, '目标克数无效时不应展示食物换算');
  await page.getByTestId('macro-carbs-input').fill('0.8');
  await page.getByTestId('macro-result').waitFor({ state: 'visible' });
  assert(
    ((await page.getByTestId('macro-carbs').textContent()) ?? '').includes('61.0'),
    '恢复 0.8 g/kg 后碳水应恢复为 61.0 g',
  );
  assert(
    (await macroEquivalentText('carbs')) === '≈ 1.6 碗米饭（39 g/碗）',
    '恢复 0.8 g/kg 后碳水食物换算应恢复为约 1.6 碗米饭',
  );

  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const card = document.querySelector('[data-testid="macro-card"]');
    let node = card?.parentElement ?? null;
    while (node && card) {
      const style = window.getComputedStyle(node);
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) {
        const cardTop = card.getBoundingClientRect().top - node.getBoundingClientRect().top + node.scrollTop;
        node.style.paddingBottom = '72px';
        node.scrollTop = Math.max(0, cardTop - 8);
        break;
      }
      node = node.parentElement;
    }
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outDir, '05-macro-calc.png') });

  // 清除今日体重后应提示先记录；重新保存后自动恢复计算
  await page.getByTestId('tab-home').click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  await cell(today, 'weight').click();
  await page.getByTestId('weight-input').waitFor({ state: 'visible' });
  await page.getByTestId('weight-clear').click();
  await page.getByTestId('weight-input').waitFor({ state: 'hidden' });
  await page.getByTestId('tab-calc').click();
  await page.getByTestId('macro-weight-missing').waitFor({ state: 'visible' });
  assert((await page.getByTestId('macro-today-weight').count()) === 0, '未记录体重时也不应显示今日体重卡片');
  assert((await page.getByTestId('macro-result').count()) === 0, '未记录今日体重时不应展示营养素结果');

  await page.getByTestId('tab-home').click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  await cell(today, 'weight').click();
  await page.getByTestId('weight-input').waitFor({ state: 'visible' });
  await page.getByTestId('weight-input').fill('152.6');
  await page.getByTestId('weight-save').click();
  await page.getByTestId('weight-input').waitFor({ state: 'hidden' });
  await page.getByTestId('tab-calc').click();
  await page.getByTestId('macro-result').waitFor({ state: 'visible' });
  assert((await page.getByTestId('macro-today-weight').count()) === 0, '重新保存体重后仍不显示今日体重卡片');
  assert((await page.getByTestId('macro-weight-missing').count()) === 0, '重新保存体重后缺失提示应消失');
  assert(
    ((await page.getByTestId('macro-protein').textContent()) ?? '').includes('38.2'),
    '重新保存今日体重后营养素结果应自动恢复',
  );

  // 营养素目标持久化：三个字段全部手动修改后刷新仍保留上次输入；非法输入不覆盖，清空后恢复默认
  const waitForMacroInputs = async (expected) => {
    await page.waitForFunction(
      (values) =>
        document.querySelector('[data-testid="macro-protein-input"]')?.value === values.protein &&
        document.querySelector('[data-testid="macro-carbs-input"]')?.value === values.carbs &&
        document.querySelector('[data-testid="macro-fat-input"]')?.value === values.fat,
      expected,
      { timeout: 5000 },
    );
  };
  await page.getByTestId('macro-protein-input').fill('0.8');
  await page.getByTestId('macro-carbs-input').fill('1.2');
  await page.getByTestId('macro-fat-input').fill('0.5');
  await page.waitForFunction(
    () => {
      const raw = window.localStorage.getItem('qoder:macro-rates:v1');
      if (!raw) return false;
      const stored = JSON.parse(raw);
      return stored.protein === '0.8' && stored.carbs === '1.2' && stored.fat === '0.5';
    },
    undefined,
    { timeout: 3000 },
  );
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('tab-calc').waitFor({ state: 'visible' });
  await page.getByTestId('tab-calc').click();
  await selectCalcFeature('macro');
  await page.getByTestId('macro-protein-input').waitFor({ state: 'visible' });
  await waitForMacroInputs({ protein: '0.8', carbs: '1.2', fat: '0.5' });
  assert(
    (await page.getByTestId('macro-protein-input').inputValue()) === '0.8' &&
      (await page.getByTestId('macro-carbs-input').inputValue()) === '1.2' &&
      (await page.getByTestId('macro-fat-input').inputValue()) === '0.5',
    '刷新后应同时恢复手动输入的蛋白质 0.8、碳水 1.2 与脂肪 0.5',
  );
  assert(
    ((await page.getByTestId('macro-protein').textContent()) ?? '').includes('61.0') &&
      ((await page.getByTestId('macro-carbs').textContent()) ?? '').includes('91.6') &&
      ((await page.getByTestId('macro-fat').textContent()) ?? '').includes('38.2'),
    '刷新恢复 0.8 / 1.2 / 0.5 g/kg 后应按 152.6 斤计算为 61.0 / 91.6 / 38.2 g',
  );
  assert(
    (await macroEquivalentText('protein')) === '≈ 10.2 个鸡蛋（6 g/个）' &&
      (await macroEquivalentText('carbs')) === '≈ 2.3 碗米饭（39 g/碗）' &&
      (await macroEquivalentText('fat')) === '≈ 3.8 汤匙食用油（10 g/汤匙）',
    '刷新恢复目标后食物换算应同步更新为约 10.2 个鸡蛋、2.3 碗米饭与 3.8 汤匙食用油',
  );
  // 非法输入不覆盖已保存值；清空脂肪后移除对应字段并在刷新后恢复默认 0.6
  await page.getByTestId('macro-protein-input').fill('25');
  await page.getByTestId('macro-fat-input').fill('');
  await page.waitForFunction(
    () => {
      const raw = window.localStorage.getItem('qoder:macro-rates:v1');
      if (!raw) return false;
      const stored = JSON.parse(raw);
      return stored.protein === '0.8' && stored.carbs === '1.2' && stored.fat === undefined;
    },
    undefined,
    { timeout: 3000 },
  );
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('tab-calc').waitFor({ state: 'visible' });
  await page.getByTestId('tab-calc').click();
  await selectCalcFeature('macro');
  await page.getByTestId('macro-protein-input').waitFor({ state: 'visible' });
  await waitForMacroInputs({ protein: '0.8', carbs: '1.2', fat: '0.6' });
  assert(
    (await page.getByTestId('macro-protein-input').inputValue()) === '0.8',
    '非法蛋白输入后刷新应保留上次合法值 0.8',
  );
  assert(
    (await page.getByTestId('macro-carbs-input').inputValue()) === '1.2',
    '刷新后应恢复上次输入的碳水目标 1.2',
  );
  assert(
    (await page.getByTestId('macro-fat-input').inputValue()) === '0.6',
    '清空脂肪目标后刷新应恢复默认 0.6',
  );
  assert(
    ((await page.getByTestId('macro-protein').textContent()) ?? '').includes('61.0'),
    '保留蛋白质 0.8 g/kg 后应按 152.6 斤计算为 61.0 g',
  );
  assert(
    ((await page.getByTestId('macro-carbs').textContent()) ?? '').includes('91.6'),
    '保留碳水 1.2 g/kg 后应按 152.6 斤计算为 91.6 g',
  );
  assert(
    ((await page.getByTestId('macro-fat').textContent()) ?? '').includes('45.8'),
    '清空脂肪恢复默认 0.6 g/kg 后应为 45.8 g',
  );
  assert(
    (await macroEquivalentText('fat')) === '≈ 4.6 汤匙食用油（10 g/汤匙）',
    '清空脂肪恢复默认 0.6 g/kg 后食物换算应恢复为约 4.6 汤匙食用油',
  );
  // 还原默认目标，供后续浅色截图展示默认值
  await page.getByTestId('macro-protein-input').fill('0.5');
  await page.getByTestId('macro-carbs-input').fill('0.8');
  await page.waitForFunction(
    () => {
      const raw = window.localStorage.getItem('qoder:macro-rates:v1');
      if (!raw) return false;
      const stored = JSON.parse(raw);
      return stored.protein === '0.5' && stored.carbs === '0.8' && stored.fat === undefined;
    },
    undefined,
    { timeout: 3000 },
  );
  console.log('✓ 每日营养素不显示今日体重卡片、仍按今日体重实时计算、食物换算、输入校验与缺失提示正常');
  console.log('✓ 营养素三个手动输入值刷新后全部保留，非法输入不覆盖，清空恢复默认');

  // 9. 体重趋势：按时间范围汇总体重并绘制折线图，切换范围不修改记录
  const historicalWeights = [
    [keyOfDay(-5), 153.0],
    [keyOfDay(-8), 153.4],
    [keyOfDay(-14), 154.2],
    [keyOfDay(-20), 153.8],
    [keyOfDay(-27), 154.8],
    [keyOfDay(-40), 156.0],
    [keyOfDay(-70), 157.2],
    [keyOfDay(-100), 158.0],
  ];
  await page.evaluate((entries) => {
    const storageKey = 'qoder:records:v1';
    const stored = JSON.parse(window.localStorage.getItem(storageKey) ?? '{}');
    for (const [dateKey, weight] of entries) {
      stored[dateKey] = { ...(stored[dateKey] ?? {}), weight };
    }
    window.localStorage.setItem(storageKey, JSON.stringify(stored));
  }, historicalWeights);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('tab-calc').waitFor({ state: 'visible' });
  await page.getByTestId('tab-calc').click();
  assert(
    (await page.getByTestId('calc-feature-trend').getAttribute('aria-selected')) === 'true',
    '刷新后计算栏目默认显示体重趋势',
  );
  const trendCard = page.getByTestId('trend-card');
  await trendCard.waitFor({ state: 'visible' });
  const trendText = async (testId) => (await page.getByTestId(testId).textContent()) ?? '';
  const trendRange = page.getByTestId('trend-range-30d');

  assert((await trendRange.getAttribute('aria-selected')) === 'true', '体重趋势默认应选择近30天');
  assert((await page.getByTestId('trend-change').count()) === 0, '体重趋势不应再有单独的区间变化区块');
  const trendCardText = (await trendCard.textContent()) ?? '';
  assert(!trendCardText.includes('较区间首日'), '体重趋势不应再显示较区间首日');
  assert((await trendText('trend-latest')).includes('最新体重'), '统计行最左侧应为最新体重');
  assert((await trendText('trend-latest')).includes('152.6 斤'), '趋势最新体重应为 152.6 斤');
  assert((await trendText('trend-average')).includes('153.4 斤'), '近30天平均值应为 153.4 斤');
  assert((await trendText('trend-min')).includes('152.1 斤'), '近30天最低值应为 152.1 斤');
  assert((await trendText('trend-max')).includes('154.8 斤'), '近30天最高值应为 154.8 斤');
  const statIds = ['trend-latest', 'trend-average', 'trend-min', 'trend-max'];
  const statRects = [];
  for (const id of statIds) {
    statRects.push(await page.getByTestId(id).boundingBox());
  }
  assert(statRects.every((rect) => rect !== null), '统计行最新体重、平均值、最低、最高均应可见');
  assert(
    statRects.every((rect) => Math.abs(rect.y - statRects[0].y) <= 1),
    '最新体重应与平均值、最低、最高在同一行',
  );
  assert(
    statRects.every((rect, index) => index === 0 || statRects[index - 1].x < rect.x),
    '统计行顺序应为最新体重、平均值、最低、最高',
  );
  for (const id of statIds) {
    const fits = await page.getByTestId(id).evaluate((element) => {
      const box = element.getBoundingClientRect();
      const children = Array.from(element.children);
      if (children.length < 2) return false;
      const value = children[children.length - 1];
      const valueBox = value.getBoundingClientRect();
      const allChildrenFit = children.every((child) => {
        const childBox = child.getBoundingClientRect();
        return childBox.left >= box.left - 1 && childBox.right <= box.right + 1;
      });
      return allChildrenFit && valueBox.height <= 24;
    });
    assert(fits, `${id} 数值应为单行且不超出统计单元格`);
  }
  const summary30 = await trendText('trend-range-summary');
  assert(
    summary30.includes('近30天') && summary30.includes('共 7 条记录'),
    '近30天应汇总 7 条体重记录',
  );
  await page.waitForTimeout(300);
  assert(
    (await page.locator('[data-testid="trend-chart"] svg').count()) === 1 &&
      (await page.locator('[data-testid="trend-chart"] path').count()) >= 1,
    '有体重数据时应绘制趋势折线图',
  );

  await page.getByTestId('trend-range-7d').click();
  assert(
    (await page.getByTestId('trend-range-7d').getAttribute('aria-selected')) === 'true',
    '应选中近7天',
  );
  const summary7 = await trendText('trend-range-summary');
  assert(
    summary7.includes('近7天') && summary7.includes('共 3 条记录'),
    '近7天应汇总 3 条体重记录',
  );
  assert((await trendText('trend-latest')).includes('152.6 斤'), '近7天最新体重应为 152.6 斤');
  assert((await trendText('trend-average')).includes('152.6 斤'), '近7天平均值应为 152.6 斤');

  await page.getByTestId('trend-range-90d').click();
  const summary90 = await trendText('trend-range-summary');
  assert(
    summary90.includes('近90天') && summary90.includes('共 9 条记录'),
    '近90天应汇总 9 条体重记录',
  );
  assert((await trendText('trend-latest')).includes('152.6 斤'), '近90天最新体重应为 152.6 斤');
  assert((await trendText('trend-average')).includes('154.1 斤'), '近90天平均值应为 154.1 斤');

  await page.getByTestId('trend-range-all').click();
  const summaryAll = await trendText('trend-range-summary');
  assert(
    summaryAll.includes('全部') && summaryAll.includes('共 10 条记录'),
    '全部范围应汇总 10 条体重记录',
  );
  assert((await trendText('trend-latest')).includes('152.6 斤'), '全部范围最新体重应为 152.6 斤');
  assert((await trendText('trend-average')).includes('154.5 斤'), '全部范围平均值应为 154.5 斤');

  // 连续快速切换各时间范围，确认选中态、统计与图表始终同步
  for (const key of ['7d', '30d', '90d', 'all', '7d', '30d']) {
    await page.getByTestId(`trend-range-${key}`).click();
    assert(
      (await page.getByTestId(`trend-range-${key}`).getAttribute('aria-selected')) === 'true',
      `连续切换后应选中 ${key}`,
    );
    assert(
      (await page.locator('[data-testid="trend-chart"] svg').count()) === 1,
      `连续切换 ${key} 后应保持折线图渲染`,
    );
  }
  const summaryAfterRapid = await trendText('trend-range-summary');
  assert(
    summaryAfterRapid.includes('近30天') && summaryAfterRapid.includes('共 7 条记录'),
    '连续切换后近30天应汇总 7 条体重记录',
  );

  await trendRange.click();
  await scrollCardToTop('trend-card', 320);
  await page.screenshot({ path: path.join(outDir, '09-trend.png') });

  await page.getByTestId('tab-home').click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  assert((await cellText(today, 'weight')) === '152.6', '切换趋势时间范围不应修改今日体重');
  assert(
    (await cellText(keyOfDay(-27), 'weight')) === '154.8',
    '切换趋势时间范围不应修改历史体重',
  );
  await page.getByTestId('tab-calc').click();
  await trendCard.waitFor({ state: 'visible' });
  console.log('✓ 体重趋势统计行（最新体重在最左）、范围切换与折线图正常，且不修改打卡记录');

  // 9.5 主页底部日期范围：快捷范围、最近天数、自定义起止日期与全部记录，并持久化上次选择
  const rangeTrigger = page.getByTestId('home-range-trigger');
  const rangeValue = page.getByTestId('home-range-value');
  const rangeSheet = page.getByTestId('range-sheet');
  const waitForStoredRange = async (expected) => {
    await page.waitForFunction(
      (value) => window.localStorage.getItem('qoder:home-range:v1') === value,
      JSON.stringify(expected),
      { timeout: 3000 },
    );
  };
  const waitForRangeValue = async (expected) => {
    await page.waitForFunction(
      (text) => document.querySelector('[data-testid="home-range-value"]')?.textContent === text,
      expected,
      { timeout: 3000 },
    );
  };
  const openRangeSheet = async () => {
    await rangeTrigger.click();
    await rangeSheet.waitFor({ state: 'visible' });
    await page.waitForTimeout(320);
  };
  const closeRangeSheet = async () => {
    await rangeSheet.waitFor({ state: 'hidden' });
  };
  // 在主页与饮食概览共用的日期范围面板中切换到目标月份
  const goToCalendarMonth = async (targetDateKey, prefix = 'range') => {
    const targetYear = Number(targetDateKey.slice(0, 4));
    const targetMonth = Number(targetDateKey.slice(5, 7));
    for (let attempt = 0; attempt < 36; attempt += 1) {
      const title = (await page.getByTestId(`${prefix}-calendar-title`).textContent()) ?? '';
      const match = title.match(/^(\d{4})年(\d{1,2})月$/);
      assert(match !== null, `日历标题应可解析，实际为 ${title}`);
      const year = Number(match[1]);
      const month = Number(match[2]);
      if (year === targetYear && month === targetMonth) return;
      const current = year * 12 + (month - 1);
      const target = targetYear * 12 + (targetMonth - 1);
      await page
        .getByTestId(`${prefix}-calendar-${current < target ? 'next' : 'prev'}`)
        .click();
      await page.waitForTimeout(60);
    }
    throw new Error('断言失败: 日历未能切换到目标月份');
  };
  const summaryOfCustomRange = (startDate, endDate) => {
    if (startDate === endDate) return endDate.slice(5);
    if (startDate.slice(0, 4) === endDate.slice(0, 4)) {
      return `${startDate.slice(5)} 至 ${endDate.slice(5)}`;
    }
    return `${startDate} 至 ${endDate}`;
  };

  await page.getByTestId('tab-home').click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  await rangeTrigger.waitFor({ state: 'visible' });
  assert((await rangeValue.textContent()) === '近30天', '主页默认日期范围应为近30天');
  const rangeBarBox = await rangeTrigger.boundingBox();
  const bottomTabsBox = await page.getByTestId('tab-home').boundingBox();
  assert(
    rangeBarBox !== null &&
      bottomTabsBox !== null &&
      rangeBarBox.y > todayBox.y &&
      rangeBarBox.y + rangeBarBox.height <= bottomTabsBox.y + 1,
    '日期范围入口应位于主页底部、栏目的上方',
  );

  // 取消不应用
  await openRangeSheet();
  await page.screenshot({ path: path.join(outDir, '11-home-range.png') });
  assert(
    (await page.getByTestId('range-preset-30').getAttribute('aria-selected')) === 'true',
    '首次打开日期范围面板应选中近30天',
  );
  assert(
    (await page.getByTestId('range-days-input').inputValue()) === '30',
    '天数输入应显示当前 30 天',
  );
  assert(
    ((await page.getByTestId('range-start-field').textContent()) ?? '').includes(keyOfDay(-29)) &&
      ((await page.getByTestId('range-end-field').textContent()) ?? '').includes(today),
    '自定义日期默认应带入最近 30 天的起止日期',
  );
  await page.getByTestId('range-preset-7').click();
  assert(
    (await page.getByTestId('range-preset-7').getAttribute('aria-selected')) === 'true',
    '点击快捷范围后应选中近7天',
  );
  await page.getByTestId('range-cancel').click();
  await closeRangeSheet();
  assert((await rangeValue.textContent()) === '近30天', '取消日期范围选择不应改变当前范围');

  // 快捷范围近7天
  await openRangeSheet();
  await page.getByTestId('range-preset-7').click();
  await page.getByTestId('range-apply').click();
  await closeRangeSheet();
  await waitForRangeValue('近7天');
  await waitForStoredRange({ mode: 'recent', days: 7 });
  await cell(today, 'weight').waitFor({ state: 'visible' });
  assert((await cell(keyOfDay(-6), 'weight').count()) === 1, '近7天应显示到 6 天前');
  assert((await cell(keyOfDay(-7), 'weight').count()) === 0, '近7天不应显示 7 天前');
  console.log('✓ 快捷日期范围近7天上限生效，取消不修改');

  // 调整显示天数：非法输入提示与聚焦、步进调整、持久化
  await openRangeSheet();
  await page.getByTestId('range-days-input').fill('0');
  await page.getByTestId('range-error').waitFor({ state: 'visible' });
  assert(
    ((await page.getByTestId('range-error').textContent()) ?? '').includes('1 - 365'),
    '非法天数应显示 1 - 365 校验提示',
  );
  await page.getByTestId('range-apply').click();
  assert(await rangeSheet.isVisible(), '天数非法时点击应用不应关闭面板');
  await page.waitForFunction(
    () => document.activeElement?.getAttribute('data-testid') === 'range-days-input',
    undefined,
    { timeout: 1500 },
  );
  await page.getByTestId('range-days-input').fill('10');
  assert((await page.getByTestId('range-error').count()) === 0, '合法天数不应显示错误提示');
  await page.getByTestId('range-days-plus').click();
  assert((await page.getByTestId('range-days-input').inputValue()) === '11', '步进加一天应为 11');
  await page.getByTestId('range-days-minus').click();
  assert((await page.getByTestId('range-days-input').inputValue()) === '10', '步进减一天应为 10');
  await page.getByTestId('range-apply').click();
  await closeRangeSheet();
  await waitForRangeValue('近10天');
  await waitForStoredRange({ mode: 'recent', days: 10 });
  await cell(keyOfDay(-9), 'weight').waitFor({ state: 'visible' });
  assert((await cell(keyOfDay(-10), 'weight').count()) === 0, '近10天不应显示 10 天前');

  await page.reload({ waitUntil: 'networkidle' });
  await cell(today, 'weight').waitFor({ state: 'visible', timeout: 15000 });
  await waitForRangeValue('近10天');
  assert((await cell(keyOfDay(-9), 'weight').count()) === 1, '刷新后近10天范围应保留');
  assert((await cell(keyOfDay(-10), 'weight').count()) === 0, '刷新后近10天上限应保留');
  console.log('✓ 最近天数调整、非法输入提示与刷新后持久化正常');

  // 自定义起止日期：通过日历选择，且不影响 BMI 全部记录最新体重基准
  const customStart = keyOfDay(-5);
  const customEnd = keyOfDay(-2);
  const expectedCustomSummary = summaryOfCustomRange(customStart, customEnd);
  await openRangeSheet();
  await page.getByTestId('range-start-field').click();
  await page.getByTestId('range-calendar-title').waitFor({ state: 'visible' });
  await goToCalendarMonth(customStart);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, '12-range-calendar.png') });
  await page.getByTestId(`range-calendar-day-${customStart}`).click();
  assert(
    ((await page.getByTestId('range-start-field').textContent()) ?? '').includes(customStart),
    '选择开始日期后应更新开始日期字段',
  );
  await page.getByTestId('range-end-field').click();
  await goToCalendarMonth(customEnd);
  await page.getByTestId(`range-calendar-day-${customEnd}`).click();
  assert(
    ((await page.getByTestId('range-start-field').textContent()) ?? '').includes(customStart) &&
      ((await page.getByTestId('range-end-field').textContent()) ?? '').includes(customEnd),
    '自定义起止日期字段应显示所选日期',
  );
  await page.getByTestId('range-apply').click();
  await closeRangeSheet();
  await waitForRangeValue(expectedCustomSummary);
  await waitForStoredRange({ mode: 'custom', startDate: customStart, endDate: customEnd });
  await cell(customEnd, 'weight').waitFor({ state: 'visible' });
  assert((await cell(customStart, 'weight').count()) === 1, '自定义范围应包含开始日期');
  assert((await cell(today, 'weight').count()) === 0, '自定义历史范围不应显示范围外的今天');
  assert((await cell(keyOfDay(-1), 'weight').count()) === 0, '自定义范围不应显示结束日期之后的行');

  await calcTab.click();
  await selectCalcFeature('bmi');
  await page.getByTestId('bmi-height-input').waitFor({ state: 'visible' });
  await scrollCardToTop('bmi-card', 420);
  assert(
    (await page.getByTestId('bmi-weight-input').inputValue()) === '152.6',
    '主页切换为不含今天的自定义范围后，BMI 仍应带入全部记录中的最新体重 152.6',
  );
  await page.getByTestId('tab-home').click();
  await cell(customEnd, 'weight').waitFor({ state: 'visible' });

  await page.reload({ waitUntil: 'networkidle' });
  await cell(customEnd, 'weight').waitFor({ state: 'visible', timeout: 15000 });
  await waitForRangeValue(expectedCustomSummary);
  assert((await cell(customStart, 'weight').count()) === 1, '刷新后自定义范围应保留');
  assert((await cell(today, 'weight').count()) === 0, '刷新后自定义范围外日期仍不显示');
  console.log('✓ 自定义起止日期通过日历选择、刷新后保留，BMI 最新体重基准不受主页范围影响');

  // 全部记录：覆盖最早一条历史体重，支持滚动查看后恢复默认 30 天
  await openRangeSheet();
  await page.getByTestId('range-preset-all').click();
  await page.getByTestId('range-apply').click();
  await closeRangeSheet();
  await waitForRangeValue('全部记录');
  await waitForStoredRange({ mode: 'all' });
  await cell(today, 'weight').waitFor({ state: 'visible' });
  const earliestHistoricalDate = keyOfDay(-100);
  await page.evaluate((dateKey) => {
    const anchorCell = document.querySelector(`[data-testid="cell-${dateKey}-weight"]`);
    let node = anchorCell?.parentElement ?? null;
    while (node) {
      const style = window.getComputedStyle(node);
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) {
        node.scrollTop = node.scrollHeight;
        node.dispatchEvent(new Event('scroll', { bubbles: true }));
        break;
      }
      node = node.parentElement;
    }
  }, today);
  await cell(earliestHistoricalDate, 'weight').waitFor({ state: 'visible', timeout: 3000 });
  assert(
    (await cell(earliestHistoricalDate, 'weight').textContent()) === '158.0',
    '全部范围应包含最早一条历史体重记录 158.0',
  );
  await openRangeSheet();
  await page.getByTestId('range-preset-30').click();
  await page.getByTestId('range-apply').click();
  await closeRangeSheet();
  await waitForRangeValue('近30天');
  await waitForStoredRange({ mode: 'recent', days: 30 });
  await cell(today, 'weight').waitFor({ state: 'visible' });
  assert((await cell(earliestHistoricalDate, 'weight').count()) === 0, '恢复近30天后不应显示 100 天前');
  console.log('✓ 全部记录覆盖最早历史数据，并可恢复默认近30天');
  await page.getByTestId('tab-calc').click();
  await page.getByTestId('trend-card').waitFor({ state: 'visible' });

  // 9.7 饮食栏目：16+8 窗口、三餐状态、时间弹层、按范围汇总的饮食概览与主页三餐单向同步
  const dietScreen = page.getByTestId('diet-screen');
  const dietSheet = page.getByTestId('diet-time-sheet');
  // 45 天前的早餐记录仅用于验证“全部”饮食范围覆盖早于近 30 天的历史记录
  const earlierDietDate = keyOfDay(-45);
  const seedDiet = async (data) => {
    await page.evaluate((value) => {
      window.localStorage.setItem('qoder:diet:v1', JSON.stringify(value));
    }, data);
  };
  const reloadToTodayHome = async () => {
    await page.reload({ waitUntil: 'networkidle' });
    await cell(today, 'weight').waitFor({ state: 'visible', timeout: 15000 });
  };
  const openDietTab = async () => {
    await dietTab.click();
    await dietScreen.waitFor({ state: 'visible' });
  };
  const waitForDietText = async (testId, expected) => {
    await page.waitForFunction(
      ({ id, text }) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '') === text,
      { id: testId, text: expected },
      { timeout: 3000 },
    );
  };
  const closeDietSheet = async () => {
    await dietSheet.waitFor({ state: 'hidden', timeout: 3000 });
  };
  const segmentScaleOf = async (locator) =>
    locator.evaluate((el) => {
      const raw = window.getComputedStyle(el).transform;
      const match = raw?.match(/^matrix(?:3d)?\(([^,]+)/);
      return match ? Number(match[1]) : 1;
    });
  // 按住绿色时间段横向拖动指定档位（每档 30 分钟），同时校验按住放大到 1.5 倍与松手恢复
  const dragDietWindow = async (targetPage, steps, segmentIndex = 0, beforeRelease) => {
    const track = targetPage.getByTestId('diet-timeline');
    const segment = targetPage.getByTestId(`diet-timeline-segment-${segmentIndex}`);
    await track.waitFor({ state: 'visible', timeout: 3000 });
    const trackBox = await track.boundingBox();
    const segmentBox = await segment.boundingBox();
    assert(
      trackBox !== null && segmentBox !== null,
      '拖动前应能获取时间轴与绿色时间段的位置',
    );
    const startX = segmentBox.x + segmentBox.width / 2;
    const startY = segmentBox.y + segmentBox.height / 2;
    const dx = (trackBox.width * steps) / 48;
    await targetPage.mouse.move(startX, startY);
    await targetPage.mouse.down();
    await targetPage.waitForTimeout(260);
    const pressedScale = await segmentScaleOf(segment);
    assert(
      Math.abs(pressedScale - 1.5) <= 0.03,
      `按住绿色时间段应放大到 1.5 倍，实际为 ${pressedScale.toFixed(3)}`,
    );
    await targetPage.mouse.move(startX + dx, startY, { steps: 12 });
    await targetPage.waitForTimeout(120);
    if (beforeRelease) await beforeRelease();
    await targetPage.mouse.up();
    await targetPage.waitForTimeout(260);
    const releasedScale = await segmentScaleOf(segment);
    assert(
      Math.abs(releasedScale - 1) <= 0.03,
      `松开绿色时间段后应恢复到 1 倍，实际为 ${releasedScale.toFixed(3)}`,
    );
  };
  // 深色示例：今天早餐窗口外、午餐窗口内、晚餐未记录；近 7 天 4 天达标、2 天未达标、1 天未记录；另有 45 天前 1 天未达标
  const darkDietData = {
    defaultWindowStart: '10:00',
    days: {
      [earlierDietDate]: {
        windowStart: '10:00',
        meals: { breakfast: '09:20' },
      },
      [sixDaysAgo]: {
        windowStart: '10:00',
        meals: { breakfast: '10:05', lunch: '12:15', dinner: '17:30' },
      },
      [fiveDaysAgo]: {
        windowStart: '10:00',
        meals: { breakfast: '09:30', lunch: '12:10', dinner: '17:40' },
      },
      [threeDaysAgo]: {
        windowStart: '10:00',
        meals: { breakfast: '10:20', lunch: '12:30', dinner: '17:40' },
      },
      [twoDaysAgo]: {
        windowStart: '11:00',
        meals: { breakfast: '11:30', lunch: '13:10', dinner: '17:50' },
      },
      [yesterday]: {
        windowStart: '10:00',
        meals: { breakfast: '10:15', lunch: '12:40', dinner: '17:35' },
      },
      [today]: {
        windowStart: '10:00',
        meals: { breakfast: '09:40', lunch: '12:25' },
      },
    },
  };
  // 浅色示例：今天三餐均在窗口内；近 7 天 5 天达标、1 天未达标、1 天未记录
  const lightDietData = {
    defaultWindowStart: '10:00',
    days: {
      [fiveDaysAgo]: {
        windowStart: '10:00',
        meals: { breakfast: '09:30', lunch: '12:10', dinner: '17:40' },
      },
      [fourDaysAgo]: {
        windowStart: '10:00',
        meals: { breakfast: '10:05', lunch: '12:30', dinner: '17:45' },
      },
      [threeDaysAgo]: {
        windowStart: '10:00',
        meals: { breakfast: '10:20', lunch: '12:30', dinner: '17:40' },
      },
      [twoDaysAgo]: {
        windowStart: '11:00',
        meals: { breakfast: '11:30', lunch: '13:10', dinner: '17:50' },
      },
      [yesterday]: {
        windowStart: '10:00',
        meals: { breakfast: '10:15', lunch: '12:40', dinner: '17:35' },
      },
      [today]: {
        windowStart: '10:00',
        meals: { breakfast: '10:15', lunch: '12:40', dinner: '17:35' },
      },
    },
  };

  await seedDiet(darkDietData);
  await reloadToTodayHome();
  await openDietTab();
  await page.waitForTimeout(300);
  assert((await dietTab.getAttribute('aria-selected')) === 'true', '点击后应选中饮食栏目');
  assert((await homeTab.getAttribute('aria-selected')) === 'false', '主页栏目应取消选中');

  // 饮食栏目顶部功能按钮：进食窗口（含三餐记录）/ 饮食概览，默认显示进食窗口，仅当前功能可见
  const dietFeatureBar = page.getByTestId('diet-feature-bar');
  await dietFeatureBar.waitFor({ state: 'visible' });
  const dietWindowCard = page.getByTestId('diet-window-card');
  const dietMealsCard = page.getByTestId('diet-meals-card');
  const dietOverviewCard = page.getByTestId('diet-overview-card');
  const dietFeatureItems = [
    { key: 'window', label: '进食窗口' },
    { key: 'overview', label: '饮食概览' },
  ];
  const dietFeatureBarBox = await dietFeatureBar.boundingBox();
  const dietDateLabelBox = await page.getByTestId('diet-date-label').boundingBox();
  const dietWindowCardBox = await dietWindowCard.boundingBox();
  assert(
    dietFeatureBarBox !== null &&
      dietDateLabelBox !== null &&
      dietWindowCardBox !== null &&
      dietFeatureBarBox.y < dietDateLabelBox.y &&
      dietFeatureBarBox.y < dietWindowCardBox.y,
    '饮食功能切换按钮应位于饮食页最顶部、日期标题与当前功能卡片上方',
  );
  let previousDietFeatureRight = -Infinity;
  for (const item of dietFeatureItems) {
    const button = page.getByTestId(`diet-feature-${item.key}`);
    assert(await button.isVisible(), `饮食页顶部应显示“${item.label}”切换按钮`);
    assert(((await button.textContent()) ?? '').includes(item.label), `饮食切换按钮应显示“${item.label}”`);
    const buttonBox = await button.boundingBox();
    assert(
      buttonBox !== null &&
        dietFeatureBarBox !== null &&
        Math.abs(buttonBox.y - dietFeatureBarBox.y) < 1 &&
        buttonBox.x >= previousDietFeatureRight,
      '进食窗口与饮食概览按钮应在同一行从左到右排列',
    );
    previousDietFeatureRight = (buttonBox?.x ?? 0) + (buttonBox?.width ?? 0);
    assert(
      (await button.getAttribute('aria-selected')) === (item.key === 'window' ? 'true' : 'false'),
      `饮食页默认应仅选中进食窗口，“${item.label}”未选中`,
    );
  }
  assert(
    (await dietWindowCard.isVisible()) &&
      (await dietMealsCard.isVisible()) &&
      !(await dietOverviewCard.isVisible()),
    '饮食页默认应显示进食窗口与三餐记录，饮食概览应隐藏',
  );
  const todayDietDateText = (await page.getByTestId('diet-date-label').textContent()) ?? '';
  assert(
    todayDietDateText.includes(`${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日`),
    `饮食页默认应显示今天日期，实际为 ${todayDietDateText}`,
  );
  assert(await page.getByTestId('diet-date-today').isVisible(), '今天应显示“今天”标签');
  assert(
    (await page.getByTestId('diet-date-prev').count()) === 0 &&
      (await page.getByTestId('diet-date-next').count()) === 0,
    '饮食页顶部不应显示上一日/下一日箭头',
  );

  assert((await page.getByTestId('diet-window-start').textContent()) === '10:00', '默认窗口开始应为 10:00');
  assert((await page.getByTestId('diet-window-end').textContent()) === '18:00', '默认窗口结束应为 18:00');
  assert(
    !((await page.getByTestId('diet-window-card').textContent()) ?? '').includes('次日结束'),
    '10:00–18:00 窗口不应标注次日结束',
  );
  assert(
    (await page.locator('[data-testid^="diet-timeline-segment-"]').count()) === 1,
    '非跨天窗口时间轴应为一段',
  );
  assert(
    ((await page.getByTestId('diet-window-card').textContent()) ?? '').includes('禁食 16 小时') &&
      ((await page.getByTestId('diet-window-card').textContent()) ?? '').includes('进食 8 小时'),
    '进食窗口卡片应显示禁食 16 小时与进食 8 小时',
  );
  assert(
    (await page.getByTestId('diet-window-minus').count()) === 0 &&
      (await page.getByTestId('diet-window-plus').count()) === 0,
    '进食窗口时间两侧不应再显示 -/+ 按钮',
  );
  const initialTrackBox = await page.getByTestId('diet-timeline').boundingBox();
  const initialSegmentBox = await page.getByTestId('diet-timeline-segment-0').boundingBox();
  assert(
    initialTrackBox !== null &&
      initialSegmentBox !== null &&
      Math.abs(initialSegmentBox.width - initialTrackBox.width * (8 / 24)) < 2 &&
      Math.abs(initialSegmentBox.x - (initialTrackBox.x + initialTrackBox.width * (10 / 24))) < 2,
    '拖动前绿色时间段应位于 24 小时时间轴 10:00–18:00 区间',
  );
  await dragDietWindow(page, 4, 0, async () => {
    await waitForDietText('diet-window-start', '12:00');
    assert(
      (await page.getByTestId('diet-window-end').textContent()) === '20:00',
      '按住向右滑动时上方时间应实时更新为 12:00–20:00',
    );
  });
  await waitForDietText('diet-window-start', '12:00');
  assert(
    (await page.getByTestId('diet-window-end').textContent()) === '20:00',
    '松手后应保持拖动后的 12:00–20:00 窗口',
  );
  await dragDietWindow(page, -4);
  await waitForDietText('diet-window-start', '10:00');
  assert(
    (await page.getByTestId('diet-window-end').textContent()) === '18:00',
    '按住向左拖回后窗口应恢复 10:00–18:00',
  );

  assert(
    (await page.getByTestId('diet-meal-summary').textContent()) === '1 / 2 在窗口内',
    '今天应汇总为 1 / 2 在窗口内',
  );
  assert((await page.getByTestId('diet-meal-time-breakfast').textContent()) === '09:40', '早餐时间应为 09:40');
  assert(
    ((await page.getByTestId('diet-meal-status-breakfast').textContent()) ?? '') === '窗口外',
    '09:40 早餐应判定为窗口外',
  );
  assert((await page.getByTestId('diet-meal-time-lunch').textContent()) === '12:25', '午餐时间应为 12:25');
  assert(
    ((await page.getByTestId('diet-meal-status-lunch').textContent()) ?? '') === '窗口内',
    '12:25 午餐应判定为窗口内',
  );
  assert((await page.getByTestId('diet-meal-time-dinner').textContent()) === '未记录', '晚餐应未记录');
  assert(
    ((await page.getByTestId('diet-meal-status-dinner').textContent()) ?? '') === '记录',
    '未记录餐次应显示记录入口',
  );
  assert(
    (await styleOf(page.getByTestId('diet-meal-status-breakfast').getByText('窗口外'), 'color')) ===
      'rgb(240, 179, 94)',
    '深色模式窗口外状态应使用琥珀色',
  );
  assert(
    (await styleOf(page.getByTestId('diet-meal-status-lunch').getByText('窗口内'), 'color')) ===
      'rgb(88, 214, 141)',
    '深色模式窗口内状态应使用强调绿色',
  );

  // 切换到顶部“饮食概览”：仅显示饮食概览卡片，进食窗口与三餐记录隐藏，所选日期标题仍可见
  await selectDietFeature('overview');
  await dietOverviewCard.waitFor({ state: 'visible' });
  assert(
    (await page.getByTestId('diet-feature-overview').getAttribute('aria-selected')) === 'true' &&
      (await page.getByTestId('diet-feature-window').getAttribute('aria-selected')) === 'false',
    '点击后应选中饮食概览按钮并取消进食窗口选中',
  );
  assert(
    !(await dietWindowCard.isVisible()) && !(await dietMealsCard.isVisible()),
    '选中饮食概览后不应显示进食窗口与三餐记录',
  );
  assert(
    (await page.getByTestId('diet-date-label').isVisible()) &&
      (await page.getByTestId('diet-date-today').isVisible()),
    '切换到饮食概览后所选日期标题与“今天”标签仍应可见',
  );
  const dietOverviewCardBox = await dietOverviewCard.boundingBox();
  assert(
    dietFeatureBarBox !== null &&
      dietOverviewCardBox !== null &&
      dietFeatureBarBox.y < dietOverviewCardBox.y,
    '选中饮食概览后功能按钮仍应位于卡片上方',
  );

  // 饮食概览默认近 7 天：标题、汇总、从旧到新、日期文案（跨月显示月/日）与点击跳转
  const dietRangeTrigger = page.getByTestId('diet-range-trigger');
  const dietRangeValue = page.getByTestId('diet-range-value');
  const formatOverviewDate = (dateKey, rangeStartKey, rangeEndKey) =>
    rangeStartKey.slice(5, 7) === rangeEndKey.slice(5, 7)
      ? String(Number(dateKey.slice(8)))
      : `${Number(dateKey.slice(5, 7))}/${Number(dateKey.slice(8))}`;
  assert(await dietRangeTrigger.isVisible(), '饮食页底部应显示日期范围入口');
  assert((await dietRangeValue.textContent()) === '近7天', '饮食概览默认日期范围应为近7天');
  assert(
    (await dietOverviewCard.getByText('饮食概览', { exact: true }).count()) === 1,
    '饮食概览卡片应显示标题“饮食概览”',
  );
  assert(
    (await page.locator('[data-testid^="diet-overview-day-"]').count()) === 7,
    '默认近7天应展示7个日期格',
  );
  const defaultOverviewDates = [
    sixDaysAgo,
    fiveDaysAgo,
    fourDaysAgo,
    threeDaysAgo,
    twoDaysAgo,
    yesterday,
    today,
  ];
  for (const dateKey of defaultOverviewDates) {
    const dayCell = page.getByTestId(`diet-overview-day-${dateKey}`);
    await dayCell.waitFor({ state: 'visible' });
    const dayText = (await dayCell.textContent()) ?? '';
    const expectedDate = formatOverviewDate(dateKey, sixDaysAgo, today);
    assert(
      dayText.includes(expectedDate),
      `${dateKey} 概览日期文案应包含 ${expectedDate}，实际为 ${dayText}`,
    );
  }
  assert(
    (await page.getByTestId(`diet-overview-day-${today}`).getAttribute('aria-selected')) === 'true',
    '默认应选中今天',
  );
  assert((await page.getByTestId('diet-overview-summary').textContent()) === '达标 4 天', '近 7 天应达标 4 天');
  const weekStatus = {
    [sixDaysAgo]: '达标',
    [fiveDaysAgo]: '未达标',
    [fourDaysAgo]: '未记录',
    [threeDaysAgo]: '达标',
    [twoDaysAgo]: '达标',
    [yesterday]: '达标',
    [today]: '未达标',
  };
  for (const [dateKey, label] of Object.entries(weekStatus)) {
    const dayCell = page.getByTestId(`diet-overview-day-${dateKey}`);
    await dayCell.waitFor({ state: 'visible' });
    assert(
      ((await dayCell.getAttribute('aria-label')) ?? '').includes(label),
      `${dateKey} 的概览状态应为${label}`,
    );
  }
  const oldestWeekBox = await page.getByTestId(`diet-overview-day-${sixDaysAgo}`).boundingBox();
  const newestWeekBox = await page.getByTestId(`diet-overview-day-${today}`).boundingBox();
  assert(
    oldestWeekBox !== null && newestWeekBox !== null && oldestWeekBox.x < newestWeekBox.x,
    '近 7 天应从旧到新排列',
  );
  assert(
    ((await page.getByTestId(`diet-overview-dot-${yesterday}`).textContent()) ?? '') === '✓',
    '达标日应显示绿勾',
  );
  assert(
    ((await page.getByTestId(`diet-overview-dot-${today}`).textContent()) ?? '') === '!',
    '未达标日应显示感叹号',
  );
  assert(
    ((await page.getByTestId(`diet-overview-dot-${fourDaysAgo}`).textContent()) ?? '') === '',
    '未记录日应显示空心圆',
  );

  // 日期切换：通过饮食概览日期格切换历史日期与今天，切回进食窗口后窗口与三餐同步更新
  await page.getByTestId(`diet-overview-day-${yesterday}`).click();
  assert((await page.getByTestId('diet-date-today').count()) === 0, '切换到历史日期后不应显示“今天”标签');
  assert(
    (await page.getByTestId(`diet-overview-day-${yesterday}`).getAttribute('aria-selected')) ===
      'true',
    '点击昨日概览格后应选中昨天',
  );
  await selectDietFeature('window');
  assert(
    (await dietWindowCard.isVisible()) && !(await dietOverviewCard.isVisible()),
    '切回进食窗口后应显示进食窗口与三餐记录并隐藏饮食概览',
  );
  await waitForDietText('diet-meal-summary', '3 / 3 在窗口内');
  await selectDietFeature('overview');
  await page.getByTestId(`diet-overview-day-${today}`).click();
  await waitForDietText('diet-date-label', todayDietDateText);
  assert(await page.getByTestId('diet-date-today').isVisible(), '回到今天应显示“今天”标签');
  await page.getByTestId(`diet-overview-day-${twoDaysAgo}`).click();
  assert(
    (await page.getByTestId(`diet-overview-day-${twoDaysAgo}`).getAttribute('aria-selected')) ===
      'true',
    '点击概览日期后应选中该日',
  );
  assert(
    (await page.getByTestId(`diet-overview-day-${today}`).getAttribute('aria-selected')) === 'false',
    '选中历史日期后今天不应保持选中',
  );
  await selectDietFeature('window');
  await waitForDietText('diet-window-start', '11:00');
  assert(
    (await page.getByTestId('diet-window-end').textContent()) === '19:00',
    '历史日期自定义窗口 11:00 应在 19:00 结束',
  );
  await selectDietFeature('overview');
  await page.getByTestId(`diet-overview-day-${today}`).click();
  assert(
    (await page.getByTestId(`diet-overview-day-${today}`).getAttribute('aria-selected')) === 'true',
    '回到今天后概览应重新选中今天',
  );
  await selectDietFeature('window');
  await waitForDietText('diet-window-start', '10:00');

  // 时间记录弹层：预填已有时间、±15 分钟、窗口内外实时切换、设为现在、取消不保存、清除不回退主页打卡
  await page.getByTestId('diet-meal-breakfast').click();
  await dietSheet.waitFor({ state: 'visible' });
  await page.waitForTimeout(280);
  assert((await page.getByTestId('diet-time-title').textContent()) === '修改早餐时间', '已有记录应显示修改标题');
  assert((await page.getByTestId('diet-time-value').textContent()) === '09:40', '弹层应预填已有早餐时间 09:40');
  assert(
    ((await page.getByTestId('diet-time-status').textContent()) ?? '') === '窗口外',
    '弹层应实时显示 09:40 在窗口外',
  );
  assert(
    (await page.getByTestId('diet-time-window').textContent()) === '窗口 10:00 – 18:00',
    '弹层应显示当天窗口范围',
  );
  assert(await page.getByTestId('diet-time-clear').isVisible(), '已有记录时应显示清除按钮');
  await page.getByTestId('diet-time-plus').click();
  await page.getByTestId('diet-time-plus').click();
  assert((await page.getByTestId('diet-time-value').textContent()) === '10:10', '09:40 加两次 15 分钟应为 10:10');
  assert(
    ((await page.getByTestId('diet-time-status').textContent()) ?? '') === '窗口内',
    '10:10 应实时切换为窗口内',
  );
  await page.getByTestId('diet-time-minus').click();
  assert((await page.getByTestId('diet-time-value').textContent()) === '09:55', '10:10 减 15 分钟应为 09:55');
  assert(
    ((await page.getByTestId('diet-time-status').textContent()) ?? '') === '窗口外',
    '09:55 应实时切换回窗口外',
  );
  await page.getByTestId('diet-time-now').click();
  const nowTimeText = (await page.getByTestId('diet-time-value').textContent()) ?? '';
  const nowMatches = await page.evaluate((value) => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return [-1, 0, 1].some((offset) => {
      const t = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        now.getHours(),
        now.getMinutes() + offset,
      );
      return `${pad(t.getHours())}:${pad(t.getMinutes())}` === value;
    });
  }, nowTimeText);
  assert(nowMatches, `“设为现在”应填入当前时间，实际为 ${nowTimeText}`);
  await page.getByTestId('diet-time-cancel').click();
  await closeDietSheet();
  assert((await page.getByTestId('diet-meal-time-breakfast').textContent()) === '09:40', '取消后早餐时间不应改变');
  assert(
    (await page.getByTestId('diet-meal-summary').textContent()) === '1 / 2 在窗口内',
    '取消后三餐汇总不应改变',
  );

  await page.getByTestId('diet-meal-breakfast').click();
  await dietSheet.waitFor({ state: 'visible' });
  assert((await page.getByTestId('diet-time-value').textContent()) === '09:40', '重新打开弹层应回到原早餐时间');
  await page.getByTestId('diet-time-clear').click();
  await closeDietSheet();
  await waitForDietText('diet-meal-time-breakfast', '未记录');
  assert(
    ((await page.getByTestId('diet-meal-status-breakfast').textContent()) ?? '') === '记录',
    '清除早餐后应恢复记录入口',
  );
  assert(
    (await page.getByTestId('diet-meal-summary').textContent()) === '1 / 1 在窗口内',
    '清除早餐后应汇总为 1 / 1 在窗口内',
  );
  await homeTab.click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  assert((await cellText(today, 'breakfast')) === '✓', '清除饮食早餐不应取消主页早餐打卡');
  await openDietTab();
  await page.waitForFunction(
    ({ key, dateKey }) => {
      const raw = window.localStorage.getItem(key);
      if (!raw) return false;
      const stored = JSON.parse(raw);
      const day = stored.days?.[dateKey];
      return (
        stored.defaultWindowStart === '10:00' &&
        day?.meals?.lunch === '12:25' &&
        day?.meals?.breakfast === undefined &&
        day?.meals?.dinner === undefined
      );
    },
    { key: 'qoder:diet:v1', dateKey: today },
    { timeout: 3000 },
  );
  await reloadToTodayHome();
  await openDietTab();
  await waitForDietText('diet-meal-time-lunch', '12:25');
  assert((await page.getByTestId('diet-meal-time-breakfast').textContent()) === '未记录', '刷新后清除的早餐应保持未记录');
  assert((await page.getByTestId('diet-meal-summary').textContent()) === '1 / 1 在窗口内', '刷新后三餐汇总应保持');

  // 主页三餐单向同步：保存晚餐自动勾选主页，清除饮食记录不取消主页打卡
  await homeTab.click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  assert((await cellText(today, 'dinner')) === '✓', '同步测试前主页晚餐应已打卡');
  await cell(today, 'dinner').click();
  await waitForCellText(today, 'dinner', '');
  await openDietTab();
  await page.getByTestId('diet-meal-dinner').click();
  await dietSheet.waitFor({ state: 'visible' });
  assert((await page.getByTestId('diet-time-title').textContent()) === '记录晚餐', '未记录餐次应显示“记录晚餐”');
  assert((await page.getByTestId('diet-time-clear').count()) === 0, '未记录餐次不应显示清除按钮');
  await page.getByTestId('diet-time-save').click();
  await closeDietSheet();
  await page.waitForFunction(
    (id) => {
      const text = document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';
      return text !== '未记录' && /^\d{2}:\d{2}$/.test(text);
    },
    'diet-meal-time-dinner',
    { timeout: 3000 },
  );
  await homeTab.click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  await waitForCellText(today, 'dinner', '✓');
  await openDietTab();
  await page.getByTestId('diet-meal-dinner').click();
  await dietSheet.waitFor({ state: 'visible' });
  assert((await page.getByTestId('diet-time-title').textContent()) === '修改晚餐时间', '已保存晚餐应显示修改标题');
  await page.getByTestId('diet-time-clear').click();
  await closeDietSheet();
  await waitForDietText('diet-meal-time-dinner', '未记录');
  await homeTab.click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  assert((await cellText(today, 'dinner')) === '✓', '清除饮食晚餐不应取消主页晚餐打卡');
  await openDietTab();

  // 窗口记忆与跨午夜：按住绿色时间段左右滑动调整；新日期/无记录日期使用上次开始时间，历史有记录日期保留当天窗口；20:00 跨到次日 04:00
  await dragDietWindow(page, 4);
  await waitForDietText('diet-window-start', '12:00');
  assert((await page.getByTestId('diet-window-end').textContent()) === '20:00', '窗口 12:00 开始应在 20:00 结束');
  await page.waitForFunction(
    ({ key, dateKey }) => {
      const raw = window.localStorage.getItem(key);
      if (!raw) return false;
      const stored = JSON.parse(raw);
      return stored.defaultWindowStart === '12:00' && stored.days?.[dateKey]?.windowStart === '12:00';
    },
    { key: 'qoder:diet:v1', dateKey: today },
    { timeout: 3000 },
  );
  await selectDietFeature('overview');
  await page.getByTestId(`diet-overview-day-${yesterday}`).click();
  await selectDietFeature('window');
  await waitForDietText('diet-window-start', '10:00');
  assert((await page.getByTestId('diet-window-end').textContent()) === '18:00', '历史日期应保留当天的 10:00–18:00 窗口');
  await selectDietFeature('overview');
  await page.getByTestId(`diet-overview-day-${fourDaysAgo}`).click();
  await selectDietFeature('window');
  await waitForDietText('diet-window-start', '12:00');
  assert((await page.getByTestId('diet-meal-summary').textContent()) === '尚未记录', '无记录日期应显示“尚未记录”');
  await selectDietFeature('overview');
  await page.getByTestId(`diet-overview-day-${today}`).click();
  await selectDietFeature('window');
  await waitForDietText('diet-window-start', '12:00');
  await dragDietWindow(page, 16);
  await waitForDietText('diet-window-start', '20:00');
  assert((await page.getByTestId('diet-window-end').textContent()) === '04:00', '窗口 20:00 开始应在次日 04:00 结束');
  assert(
    ((await page.getByTestId('diet-window-card').textContent()) ?? '').includes('次日结束'),
    '跨天窗口应标注“次日结束”',
  );
  assert(
    (await page.locator('[data-testid^="diet-timeline-segment-"]').count()) === 2,
    '跨天窗口时间轴应拆成两段',
  );
  // 跨午夜拆成两段后，拖动任一段都能继续调整
  await dragDietWindow(page, 1, 1);
  await waitForDietText('diet-window-start', '20:30');
  assert((await page.getByTestId('diet-window-end').textContent()) === '04:30', '拖动跨午夜后段后窗口应为 20:30–次日 04:30');
  await dragDietWindow(page, -1, 0);
  await waitForDietText('diet-window-start', '20:00');
  assert((await page.getByTestId('diet-window-end').textContent()) === '04:00', '拖回后跨天窗口应恢复 20:00–次日 04:00');
  await page.getByTestId('diet-meal-lunch').click();
  await dietSheet.waitFor({ state: 'visible' });
  assert(
    (await page.getByTestId('diet-time-window').textContent()) === '窗口 20:00 – 次日 04:00',
    '时间弹层应显示跨天窗口范围',
  );
  assert(
    ((await page.getByTestId('diet-time-status').textContent()) ?? '') === '窗口外',
    '12:25 午餐在 20:00–04:00 窗口外',
  );
  await page.getByTestId('diet-time-cancel').click();
  await closeDietSheet();

  // 饮食概览日期范围：底部入口与主页一致，支持快捷范围、最近天数、自定义日历与全部记录，并独立持久化
  const dietRangeSheet = page.getByTestId('diet-range-sheet');
  const waitForDietRangeValue = async (expected) => {
    await page.waitForFunction(
      (text) => document.querySelector('[data-testid="diet-range-value"]')?.textContent === text,
      expected,
      { timeout: 3000 },
    );
  };
  const waitForStoredDietRange = async (expected) => {
    await page.waitForFunction(
      (value) => window.localStorage.getItem('qoder:diet-range:v1') === value,
      JSON.stringify(expected),
      { timeout: 3000 },
    );
  };
  const openDietRangeSheet = async () => {
    await dietRangeTrigger.click();
    await dietRangeSheet.waitFor({ state: 'visible' });
    await page.waitForTimeout(320);
  };
  const closeDietRangeSheet = async () => {
    await dietRangeSheet.waitFor({ state: 'hidden', timeout: 3000 });
  };
  await seedDiet(darkDietData);
  await reloadToTodayHome();
  await openDietTab();
  await selectDietFeature('overview');
  await page.waitForTimeout(300);
  assert((await dietRangeValue.textContent()) === '近7天', '刷新后饮食概览默认日期范围应为近7天');
  const dietRangeBox = await dietRangeTrigger.boundingBox();
  const dietTabsBox = await dietTab.boundingBox();
  assert(
    dietRangeBox !== null &&
      dietTabsBox !== null &&
      rangeBarBox !== null &&
      dietRangeBox.y + dietRangeBox.height <= dietTabsBox.y + 1 &&
      Math.abs(dietRangeBox.y - rangeBarBox.y) < 1 &&
      Math.abs(dietRangeBox.x - rangeBarBox.x) < 1 &&
      Math.abs(dietRangeBox.width - rangeBarBox.width) < 1 &&
      Math.abs(dietRangeBox.height - rangeBarBox.height) < 1,
    '饮食概览日期范围入口应固定在饮食页底部，位置与尺寸与主页日期范围入口一致',
  );

  // 取消不应用与面板默认草稿
  await openDietRangeSheet();
  assert(
    (await page.getByTestId('diet-range-preset-7').getAttribute('aria-selected')) === 'true',
    '首次打开饮食日期范围面板应选中近7天',
  );
  assert(
    (await page.getByTestId('diet-range-days-input').inputValue()) === '7',
    '饮食范围面板天数输入应显示当前 7 天',
  );
  assert(
    ((await page.getByTestId('diet-range-start-field').textContent()) ?? '').includes(sixDaysAgo) &&
      ((await page.getByTestId('diet-range-end-field').textContent()) ?? '').includes(today),
    '饮食范围面板自定义日期默认应带入最近 7 天起止日期',
  );
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, '18-diet-range.png') });
  await page.getByTestId('diet-range-preset-30').click();
  await page.getByTestId('diet-range-cancel').click();
  await closeDietRangeSheet();
  assert((await dietRangeValue.textContent()) === '近7天', '取消饮食日期范围选择不应改变当前范围');
  assert(
    (await page.locator('[data-testid^="diet-overview-day-"]').count()) === 7,
    '取消饮食日期范围选择后概览应保持 7 天',
  );

  // 快捷近30天：多行网格换行、跨月日期显示、汇总与从旧到新顺序
  await openDietRangeSheet();
  await page.getByTestId('diet-range-preset-30').click();
  assert(
    (await page.getByTestId('diet-range-preset-30').getAttribute('aria-selected')) === 'true',
    '点击快捷范围后应选中近30天',
  );
  await page.getByTestId('diet-range-apply').click();
  await closeDietRangeSheet();
  await waitForDietRangeValue('近30天');
  await waitForStoredDietRange({ mode: 'recent', days: 30 });
  assert(
    (await page.locator('[data-testid^="diet-overview-day-"]').count()) === 30,
    '近30天饮食概览应展示 30 个日期格',
  );
  assert((await page.getByTestId('diet-overview-summary').textContent()) === '达标 4 天', '近30天饮食概览应达标 4 天');
  const oldest30Key = keyOfDay(-29);
  const eighth30Key = keyOfDay(-22);
  const oldest30Cell = page.getByTestId(`diet-overview-day-${oldest30Key}`);
  await oldest30Cell.waitFor({ state: 'attached' });
  assert(
    ((await oldest30Cell.getAttribute('aria-label')) ?? '').includes('未记录'),
    '近30天应包含 29 天前未记录日期',
  );
  assert(
    ((await oldest30Cell.textContent()) ?? '').includes(formatOverviewDate(oldest30Key, oldest30Key, today)),
    '近30天最早日期文案应按范围月份格式显示',
  );
  await scrollCardToTop('diet-overview-card', 16);
  await page.waitForTimeout(300);
  const oldest30Box = await oldest30Cell.boundingBox();
  const eighth30Box = await page.getByTestId(`diet-overview-day-${eighth30Key}`).boundingBox();
  assert(
    oldest30Box !== null &&
      eighth30Box !== null &&
      eighth30Box.y > oldest30Box.y + 10 &&
      Math.abs(eighth30Box.x - oldest30Box.x) < 1,
    '近30天饮食概览应按每行 7 天换行排列',
  );
  await page.screenshot({ path: path.join(outDir, '17-diet-overview-30.png') });

  // 最近天数输入：非法天数提示与聚焦、合法天数应用，且不影响主页日期范围
  await openDietRangeSheet();
  await page.getByTestId('diet-range-days-input').fill('0');
  await page.getByTestId('diet-range-error').waitFor({ state: 'visible' });
  assert(
    ((await page.getByTestId('diet-range-error').textContent()) ?? '').includes('1 - 365'),
    '饮食范围面板非法天数应显示 1 - 365 校验提示',
  );
  await page.getByTestId('diet-range-apply').click();
  assert(await dietRangeSheet.isVisible(), '饮食范围天数非法时点击应用不应关闭面板');
  await page.waitForFunction(
    () => document.activeElement?.getAttribute('data-testid') === 'diet-range-days-input',
    undefined,
    { timeout: 1500 },
  );
  await page.getByTestId('diet-range-days-input').fill('10');
  assert((await page.getByTestId('diet-range-error').count()) === 0, '饮食范围合法天数不应显示错误提示');
  await page.getByTestId('diet-range-apply').click();
  await closeDietRangeSheet();
  await waitForDietRangeValue('近10天');
  await waitForStoredDietRange({ mode: 'recent', days: 10 });
  assert(
    (await page.locator('[data-testid^="diet-overview-day-"]').count()) === 10,
    '近10天饮食概览应展示 10 个日期格',
  );
  assert(
    (await page.evaluate(() => window.localStorage.getItem('qoder:home-range:v1'))) ===
      JSON.stringify({ mode: 'recent', days: 30 }),
    '修改饮食日期范围不应修改主页日期范围存储',
  );
  assert((await rangeValue.textContent()) === '近30天', '修改饮食日期范围不应修改主页日期范围入口');

  // 自定义起止日期：通过日历选择 3 天，点击概览日期跳转，刷新后保留
  const dietCustomStart = threeDaysAgo;
  const dietCustomEnd = yesterday;
  const expectedDietCustomSummary = summaryOfCustomRange(dietCustomStart, dietCustomEnd);
  await openDietRangeSheet();
  await page.getByTestId('diet-range-start-field').click();
  await page.getByTestId('diet-range-calendar-title').waitFor({ state: 'visible' });
  await goToCalendarMonth(dietCustomStart, 'diet-range');
  await page.getByTestId(`diet-range-calendar-day-${dietCustomStart}`).click();
  assert(
    ((await page.getByTestId('diet-range-start-field').textContent()) ?? '').includes(dietCustomStart),
    '饮食范围选择开始日期后应更新开始日期字段',
  );
  await page.getByTestId('diet-range-end-field').click();
  await goToCalendarMonth(dietCustomEnd, 'diet-range');
  await page.getByTestId(`diet-range-calendar-day-${dietCustomEnd}`).click();
  assert(
    ((await page.getByTestId('diet-range-start-field').textContent()) ?? '').includes(dietCustomStart) &&
      ((await page.getByTestId('diet-range-end-field').textContent()) ?? '').includes(dietCustomEnd),
    '饮食范围自定义起止日期字段应显示所选日期',
  );
  await page.getByTestId('diet-range-apply').click();
  await closeDietRangeSheet();
  await waitForDietRangeValue(expectedDietCustomSummary);
  await waitForStoredDietRange({ mode: 'custom', startDate: dietCustomStart, endDate: dietCustomEnd });
  assert(
    (await page.locator('[data-testid^="diet-overview-day-"]').count()) === 3,
    '自定义 3 天饮食概览应展示 3 个日期格',
  );
  assert((await page.getByTestId('diet-overview-summary').textContent()) === '达标 3 天', '自定义 3 天饮食概览应达标 3 天');
  for (const dateKey of [dietCustomStart, twoDaysAgo, dietCustomEnd]) {
    assert(
      ((await page.getByTestId(`diet-overview-day-${dateKey}`).textContent()) ?? '').includes(
        formatOverviewDate(dateKey, dietCustomStart, dietCustomEnd),
      ),
      `自定义范围 ${dateKey} 日期文案应按范围月份格式显示`,
    );
  }
  await page.getByTestId(`diet-overview-day-${twoDaysAgo}`).click();
  await waitForDietText('diet-window-start', '11:00');
  assert(
    (await page.getByTestId(`diet-overview-day-${twoDaysAgo}`).getAttribute('aria-selected')) === 'true',
    '自定义范围中点击概览日期应选中该日并跳转',
  );
  await page.reload({ waitUntil: 'networkidle' });
  await cell(today, 'weight').waitFor({ state: 'visible', timeout: 15000 });
  await openDietTab();
  await selectDietFeature('overview');
  await waitForDietRangeValue(expectedDietCustomSummary);
  assert(
    (await page.locator('[data-testid^="diet-overview-day-"]').count()) === 3,
    '刷新后自定义 3 天饮食概览应保留',
  );
  assert((await page.getByTestId('diet-overview-summary').textContent()) === '达标 3 天', '刷新后自定义范围达标天数应保留');
  await waitForRangeValue('近30天');
  assert((await rangeValue.textContent()) === '近30天', '刷新后主页日期范围应仍为近30天');

  // 全部记录：覆盖 45 天前最早饮食记录并多行展示，随后恢复默认近 7 天并持久化
  const expectedAllDietDays =
    Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${earlierDietDate}T00:00:00Z`)) / 86400000) + 1;
  await openDietRangeSheet();
  await page.getByTestId('diet-range-preset-all').click();
  assert(
    (await page.getByTestId('diet-range-preset-all').getAttribute('aria-selected')) === 'true',
    '点击全部后应选中全部',
  );
  await page.getByTestId('diet-range-apply').click();
  await closeDietRangeSheet();
  await waitForDietRangeValue('全部记录');
  await waitForStoredDietRange({ mode: 'all' });
  assert(
    (await page.locator('[data-testid^="diet-overview-day-"]').count()) === expectedAllDietDays,
    `全部饮食概览应展示 ${expectedAllDietDays} 个日期格`,
  );
  assert((await page.getByTestId('diet-overview-summary').textContent()) === '达标 4 天', '全部饮食概览应达标 4 天');
  const earliestDietCell = page.getByTestId(`diet-overview-day-${earlierDietDate}`);
  await earliestDietCell.waitFor({ state: 'attached' });
  assert(
    ((await earliestDietCell.getAttribute('aria-label')) ?? '').includes('未达标'),
    '全部饮食概览应包含 45 天前的未达标记录',
  );
  await scrollCardToTop('diet-overview-card', 16);
  await page.waitForTimeout(200);
  const earliestDietBox = await earliestDietCell.boundingBox();
  const eighthAllDietKey = keyOfDay(-38);
  const eighthAllDietBox = await page.getByTestId(`diet-overview-day-${eighthAllDietKey}`).boundingBox();
  assert(
    earliestDietBox !== null &&
      eighthAllDietBox !== null &&
      eighthAllDietBox.y > earliestDietBox.y + 10 &&
      Math.abs(eighthAllDietBox.x - earliestDietBox.x) < 1,
    '全部饮食概览应按每行 7 天换行排列',
  );

  await openDietRangeSheet();
  await page.getByTestId('diet-range-preset-7').click();
  await page.getByTestId('diet-range-apply').click();
  await closeDietRangeSheet();
  await waitForDietRangeValue('近7天');
  await waitForStoredDietRange({ mode: 'recent', days: 7 });
  assert(
    (await page.locator('[data-testid^="diet-overview-day-"]').count()) === 7,
    '恢复近7天后饮食概览应展示 7 个日期格',
  );
  assert((await page.getByTestId('diet-overview-summary').textContent()) === '达标 4 天', '恢复近7天后应达标 4 天');
  await page.reload({ waitUntil: 'networkidle' });
  await cell(today, 'weight').waitFor({ state: 'visible', timeout: 15000 });
  await openDietTab();
  await selectDietFeature('overview');
  await waitForDietRangeValue('近7天');
  assert(
    (await page.locator('[data-testid^="diet-overview-day-"]').count()) === 7,
    '刷新后近7天饮食日期范围应保留',
  );
  await homeTab.click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  assert((await rangeValue.textContent()) === '近30天', '饮食日期范围操作后主页日期范围应保持独立');
  await openDietTab();
  assert(
    (await page.getByTestId('diet-feature-overview').getAttribute('aria-selected')) === 'true' &&
      (await dietOverviewCard.isVisible()),
    '切换栏目返回饮食页后应保留选中的饮食概览',
  );
  console.log('✓ 饮食栏目顶部按钮切换进食窗口 / 饮食概览，概览日期范围：底部入口与主页一致，支持近7/30/10天、自定义、全部、非法校验、换行展示与独立持久化');

  // 饮食深浅模式截图
  await page.emulateMedia({ colorScheme: 'dark' });
  await seedDiet(darkDietData);
  await reloadToTodayHome();
  await openDietTab();
  await page.waitForTimeout(350);
  assert(
    (await page.getByTestId('diet-feature-window').getAttribute('aria-selected')) === 'true' &&
      (await dietWindowCard.isVisible()) &&
      !(await dietOverviewCard.isVisible()),
    '刷新后饮食页应默认选中并显示进食窗口',
  );
  assert(
    (await styleOf(page.getByTestId('diet-feature-window').getByText('进食窗口', { exact: true }), 'color')) ===
      'rgb(88, 214, 141)',
    '深色模式选中的“进食窗口”按钮文字应为强调绿色',
  );
  assert(
    (await styleOf(page.getByTestId('diet-feature-overview').getByText('饮食概览', { exact: true }), 'color')) ===
      'rgb(207, 218, 210)',
    '深色模式未选中的“饮食概览”按钮文字应为次要文字色',
  );
  assert(
    (await styleOf(page.getByTestId('diet-window-card'), 'background-color')) === 'rgb(20, 28, 23)',
    '深色模式饮食卡片应使用深色表面色',
  );
  await page.screenshot({ path: path.join(outDir, '14-diet-dark.png') });
  await page.getByTestId('diet-meal-breakfast').click();
  await dietSheet.waitFor({ state: 'visible' });
  await page.waitForTimeout(350);
  assert(
    (await styleOf(dietSheet, 'background-color')) === 'rgb(20, 28, 23)',
    '深色模式时间面板应使用深色表面色',
  );
  await page.screenshot({ path: path.join(outDir, '15-diet-time-sheet.png') });
  await page.getByTestId('diet-time-cancel').click();
  await closeDietSheet();

  await seedDiet(lightDietData);
  await page.emulateMedia({ colorScheme: 'light' });
  await reloadToTodayHome();
  await openDietTab();
  await page.waitForTimeout(350);
  assert(
    (await styleOf(page.getByTestId('diet-window-card'), 'background-color')) === 'rgb(255, 255, 255)',
    '浅色模式饮食卡片应为白色',
  );
  assert(
    (await styleOf(page.getByTestId('diet-date-label'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式饮食日期标题应为黑色',
  );
  assert(
    (await page.getByTestId('diet-meal-summary').textContent()) === '3 / 3 在窗口内',
    '浅色示例数据三餐应均在窗口内',
  );
  assert(
    (await styleOf(page.getByTestId('diet-feature-window').getByText('进食窗口', { exact: true }), 'color')) ===
      'rgb(21, 128, 61)',
    '浅色模式选中的“进食窗口”按钮文字应为深绿色',
  );
  assert(
    (await styleOf(page.getByTestId('diet-feature-overview').getByText('饮食概览', { exact: true }), 'color')) ===
      'rgb(44, 56, 50)',
    '浅色模式未选中的“饮食概览”按钮文字应为深色次要文字',
  );
  assert(
    (await styleOf(page.getByTestId('diet-meal-status-lunch').getByText('窗口内'), 'color')) ===
      'rgb(21, 128, 61)',
    '浅色模式窗口内状态应为深绿色',
  );
  await page.screenshot({ path: path.join(outDir, '16-diet-light.png') });
  await selectDietFeature('overview');
  await page.getByTestId('diet-overview-card').waitFor({ state: 'visible' });
  await page.waitForTimeout(240);
  assert(
    (await styleOf(page.getByTestId('diet-overview-card'), 'background-color')) === 'rgb(255, 255, 255)',
    '浅色模式饮食概览卡片应为白色',
  );
  assert(
    (await styleOf(page.getByTestId('diet-feature-overview').getByText('饮食概览', { exact: true }), 'color')) ===
      'rgb(21, 128, 61)',
    '浅色模式选中的“饮食概览”按钮文字应为深绿色',
  );
  assert(
    (await styleOf(page.getByTestId('diet-feature-window').getByText('进食窗口', { exact: true }), 'color')) ===
      'rgb(44, 56, 50)',
    '浅色模式未选中的“进食窗口”按钮文字应为深色次要文字',
  );
  assert(
    (await page.getByTestId('diet-overview-summary').textContent()) === '达标 5 天',
    '浅色示例数据应达标 5 天',
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(200);
  await page.getByTestId('tab-calc').click();
  await page.getByTestId('trend-card').waitFor({ state: 'visible' });
  console.log(
    '✓ 饮食栏目：顶部按钮切换进食窗口 / 饮食概览、16+8 窗口按住放大与拖动调整、跨午夜、三餐状态、时间弹层、按范围汇总的饮食概览、主页单向同步、持久化与深浅模式截图正常',
  );

  // 9.8 食物栏目：自定义食物表单校验、添加、编辑、删除、按最新添加排序与本地持久化
  const foodScreen = page.getByTestId('food-screen');
  const foodError = page.getByTestId('food-error');
  const foodNameInput = page.getByTestId('food-name-input');
  const waitForFoodTitle = async (expected) => {
    await page.waitForFunction(
      (text) => document.querySelector('[data-testid="food-form-title"]')?.textContent === text,
      expected,
      { timeout: 2000 },
    );
  };
  const waitForFoodRowCount = async (expected) => {
    await page.waitForFunction(
      (count) => document.querySelectorAll('[data-testid^="food-row-"]').length === count,
      expected,
      { timeout: 2000 },
    );
  };
  const fillFood = async (foodName, protein, carbs, fat) => {
    await foodNameInput.fill(foodName);
    await page.getByTestId('food-protein-input').fill(protein);
    await page.getByTestId('food-carbs-input').fill(carbs);
    await page.getByTestId('food-fat-input').fill(fat);
  };
  await foodTab.click();
  await foodScreen.waitFor({ state: 'visible' });
  assert((await foodTab.getAttribute('aria-selected')) === 'true', '点击后应选中食物栏目');
  assert((await homeTab.getAttribute('aria-selected')) === 'false', '主页栏目应取消选中');
  assert((await dietTab.getAttribute('aria-selected')) === 'false', '饮食栏目应取消选中');
  assert((await calcTab.getAttribute('aria-selected')) === 'false', '计算栏目应取消选中');
  assert((await page.getByTestId('food-form-title').textContent()) === '添加食物', '食物表单默认标题应为“添加食物”');
  assert((await page.getByTestId('food-list-title').textContent()) === '我的食物', '列表标题应为“我的食物”');
  assert(
    ((await page.getByTestId('food-empty').textContent()) ?? '').includes('还没有添加食物'),
    '食物库为空时应显示空状态提示',
  );
  assert((await page.locator('[data-testid^="food-row-"]').count()) === 0, '初始不应显示食物列表项');
  assert(
    (await styleOf(page.getByTestId('food-form-card'), 'background-color')) === 'rgb(20, 28, 23)',
    '深色模式食物卡片应使用深色表面色',
  );

  // 表单校验：空名称、全空营养素、非法数字、超范围、合计超过 100 g 与同名食物
  await page.getByTestId('food-submit').click();
  await foodError.waitFor({ state: 'visible' });
  assert((await foodError.textContent()) === '请输入食物名称', '空名称应提示“请输入食物名称”');
  await fillFood('   ', '', '', '');
  await page.getByTestId('food-submit').click();
  assert((await foodError.textContent()) === '请输入食物名称', '仅空白名称应按空名称校验');
  await fillFood('鸡胸肉', '', '', '');
  await page.getByTestId('food-submit').click();
  assert((await foodError.textContent()) === '请至少填写一项大于 0 的营养素', '营养素全空应提示至少填写一项');
  await page.getByTestId('food-protein-input').fill('abc');
  await page.getByTestId('food-submit').click();
  assert(
    (await foodError.textContent()) === '每项营养素请输入 0 - 100 之间的克数，可保留两位小数',
    '非数字营养素应提示 0 - 100 范围',
  );
  await page.getByTestId('food-protein-input').fill('');
  await page.getByTestId('food-carbs-input').fill('100.5');
  await page.getByTestId('food-submit').click();
  assert(
    (await foodError.textContent()) === '每项营养素请输入 0 - 100 之间的克数，可保留两位小数',
    '超过 100 g 的单营养素应提示 0 - 100 范围',
  );
  await page.getByTestId('food-protein-input').fill('60');
  await page.getByTestId('food-carbs-input').fill('30');
  await page.getByTestId('food-fat-input').fill('20');
  await page.getByTestId('food-submit').click();
  assert(
    (await foodError.textContent()) === '每 100 g 中蛋白质、碳水、脂肪合计不能超过 100 g',
    '三项营养素合计超过 100 g 应提示合计上限',
  );
  await page.getByTestId('food-protein-input').fill('23.1');
  await page.getByTestId('food-carbs-input').fill('0');
  await page.getByTestId('food-fat-input').fill('1.2');
  await page.getByTestId('food-submit').click();
  await page.getByTestId('food-row-0').waitFor({ state: 'visible' });
  assert((await foodError.count()) === 0, '添加成功后不应显示错误提示');
  assert((await page.getByTestId('food-name-0').textContent()) === '鸡胸肉', '第一项应为鸡胸肉');
  assert(
    (await page.getByTestId('food-macros-0').textContent()) ===
      '每 100 g · 蛋白质 23.1 g · 碳水 0 g · 脂肪 1.2 g',
    '食物营养素摘要应显示每 100 g 的蛋白质、碳水与脂肪克数',
  );
  assert((await foodNameInput.inputValue()) === '', '添加成功后名称输入应清空');
  assert(
    (await page.getByTestId('food-protein-input').inputValue()) === '' &&
      (await page.getByTestId('food-carbs-input').inputValue()) === '' &&
      (await page.getByTestId('food-fat-input').inputValue()) === '',
    '添加成功后营养素输入应清空',
  );
  assert((await page.getByTestId('food-empty').count()) === 0, '有食物后应隐藏空状态');

  // 空营养素按 0 记录；新添加的食物排在最前；同名（忽略首尾空格）不可重复
  await fillFood('米饭', '2.6', '25.9', '');
  await page.getByTestId('food-submit').click();
  await waitForFoodRowCount(2);
  assert((await page.getByTestId('food-name-0').textContent()) === '米饭', '最新添加的食物应排在最前');
  assert((await page.getByTestId('food-name-1').textContent()) === '鸡胸肉', '较早已添加的食物应后移');
  assert(
    (await page.getByTestId('food-macros-0').textContent()) ===
      '每 100 g · 蛋白质 2.6 g · 碳水 25.9 g · 脂肪 0 g',
    '未填写的营养素应按 0 g 显示',
  );
  await fillFood(' 米饭 ', '1', '0', '0');
  await page.getByTestId('food-submit').click();
  await foodError.waitFor({ state: 'visible' });
  assert((await foodError.textContent()) === '已有同名食物', '同名食物应提示“已有同名食物”');
  assert((await page.locator('[data-testid^="food-row-"]').count()) === 2, '同名食物不应被添加');
  await fillFood('全脂牛奶', '3.2', '4.8', '3.6');
  await page.getByTestId('food-submit').click();
  await waitForFoodRowCount(3);
  assert(
    (await page.getByTestId('food-name-0').textContent()) === '全脂牛奶' &&
      (await page.getByTestId('food-name-1').textContent()) === '米饭' &&
      (await page.getByTestId('food-name-2').textContent()) === '鸡胸肉',
    '食物列表应按最新添加排在最前',
  );
  await page.waitForFunction(
    () => {
      const raw = window.localStorage.getItem('qoder:foods:v1');
      if (!raw) return false;
      try {
        return JSON.parse(raw).length === 3;
      } catch {
        return false;
      }
    },
    undefined,
    { timeout: 2000 },
  );
  const storedFoods = await page.evaluate(() => JSON.parse(window.localStorage.getItem('qoder:foods:v1') ?? 'null'));
  assert(
    Array.isArray(storedFoods) &&
      storedFoods.length === 3 &&
      storedFoods.every(
        (food) =>
          typeof food.id === 'string' &&
          food.id.startsWith('food-') &&
          typeof food.name === 'string' &&
          typeof food.protein === 'number' &&
          typeof food.carbs === 'number' &&
          typeof food.fat === 'number',
      ),
    '食物库应以含 id 与三项营养素的数组保存',
  );
  assert(
    new Set(storedFoods.map((food) => food.id)).size === 3 &&
      storedFoods[0].name === '全脂牛奶' &&
      storedFoods[0].protein === 3.2 &&
      storedFoods[0].carbs === 4.8 &&
      storedFoods[0].fat === 3.6 &&
      storedFoods[1].name === '米饭' &&
      storedFoods[1].fat === 0,
    '保存的食物顺序、数值与空项按 0 记录应正确',
  );
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, '19-food-dark.png') });

  // 编辑：回填表单并聚焦名称；同名校验忽略自身；保存后保持原位置；取消不保存
  await page.getByTestId('food-edit-1').click();
  await waitForFoodTitle('编辑食物');
  assert((await page.getByTestId('food-cancel-edit')).isVisible(), '编辑状态应显示取消按钮');
  assert((await page.getByTestId('food-submit').textContent()) === '保存修改', '编辑状态按钮应为“保存修改”');
  assert((await foodNameInput.inputValue()) === '米饭', '编辑应回填食物名称');
  assert(
    (await page.getByTestId('food-protein-input').inputValue()) === '2.6' &&
      (await page.getByTestId('food-carbs-input').inputValue()) === '25.9' &&
      (await page.getByTestId('food-fat-input').inputValue()) === '0',
    '编辑应回填三项营养素',
  );
  await page.waitForFunction(
    () => document.activeElement?.getAttribute('data-testid') === 'food-name-input',
    undefined,
    { timeout: 2000 },
  );
  await page.getByTestId('food-name-input').fill('鸡胸肉');
  await page.getByTestId('food-submit').click();
  await foodError.waitFor({ state: 'visible' });
  assert((await foodError.textContent()) === '已有同名食物', '编辑为其他已有食物名称应提示重名');
  assert((await page.getByTestId('food-form-title').textContent()) === '编辑食物', '重名失败后应保持编辑状态');
  assert((await page.getByTestId('food-name-1').textContent()) === '米饭', '重名失败后列表不应改变');
  await page.getByTestId('food-name-input').fill('米饭（熟）');
  await page.getByTestId('food-protein-input').fill('2.8');
  await page.getByTestId('food-fat-input').fill('0.3');
  await page.getByTestId('food-submit').click();
  await waitForFoodTitle('添加食物');
  assert((await page.getByTestId('food-cancel-edit').count()) === 0, '保存后应退出编辑状态');
  assert((await page.getByTestId('food-submit').textContent()) === '添加食物', '保存后按钮应恢复“添加食物”');
  assert(
    (await page.getByTestId('food-name-1').textContent()) === '米饭（熟）' &&
      (await page.getByTestId('food-name-2').textContent()) === '鸡胸肉',
    '保存修改后食物应保持在原位置',
  );
  assert(
    (await page.getByTestId('food-macros-1').textContent()) ===
      '每 100 g · 蛋白质 2.8 g · 碳水 25.9 g · 脂肪 0.3 g',
    '保存修改后营养素摘要应更新',
  );
  assert((await foodNameInput.inputValue()) === '', '保存修改后表单应清空');
  await page.getByTestId('food-edit-1').click();
  await waitForFoodTitle('编辑食物');
  await page.getByTestId('food-submit').click();
  await waitForFoodTitle('添加食物');
  assert((await page.getByTestId('food-name-1').textContent()) === '米饭（熟）', '编辑时不修改名称应可保存');
  assert((await page.locator('[data-testid^="food-row-"]').count()) === 3, '编辑自身名称不应被误判为重复');

  await page.getByTestId('food-edit-2').click();
  await waitForFoodTitle('编辑食物');
  await page.getByTestId('food-name-input').fill('不该保存');
  await page.getByTestId('food-cancel-edit').click();
  await waitForFoodTitle('添加食物');
  assert((await page.getByTestId('food-name-2').textContent()) === '鸡胸肉', '取消编辑不应修改食物');
  assert((await foodNameInput.inputValue()) === '', '取消编辑后表单应清空');

  // 删除正在编辑的食物应移除该项并退出编辑；重新添加后刷新页面验证持久化
  await page.getByTestId('food-edit-0').click();
  await waitForFoodTitle('编辑食物');
  await page.getByTestId('food-delete-0').click();
  await waitForFoodRowCount(2);
  assert((await page.getByTestId('food-form-title').textContent()) === '添加食物', '删除正在编辑的食物后应退出编辑');
  assert((await foodNameInput.inputValue()) === '', '删除正在编辑的食物后表单应清空');
  assert(
    (await page.getByTestId('food-name-0').textContent()) === '米饭（熟）' &&
      (await page.getByTestId('food-name-1').textContent()) === '鸡胸肉',
    '删除后剩余食物顺序应正确',
  );
  await fillFood('全脂牛奶', '3.2', '4.8', '3.6');
  await page.getByTestId('food-submit').click();
  await waitForFoodRowCount(3);
  await page.waitForFunction(
    () => {
      const raw = window.localStorage.getItem('qoder:foods:v1');
      if (!raw) return false;
      try {
        const stored = JSON.parse(raw);
        return stored.length === 3 && stored[1]?.name === '米饭（熟）' && stored[2]?.name === '鸡胸肉';
      } catch {
        return false;
      }
    },
    undefined,
    { timeout: 2000 },
  );
  await page.reload({ waitUntil: 'networkidle' });
  await cell(today, 'weight').waitFor({ state: 'visible', timeout: 15000 });
  await foodTab.click();
  await foodScreen.waitFor({ state: 'visible' });
  await waitForFoodRowCount(3);
  assert(
    (await page.getByTestId('food-name-0').textContent()) === '全脂牛奶' &&
      (await page.getByTestId('food-name-1').textContent()) === '米饭（熟）' &&
      (await page.getByTestId('food-name-2').textContent()) === '鸡胸肉',
    '刷新后食物库应按保存顺序恢复',
  );
  assert(
    (await page.getByTestId('food-macros-1').textContent()) ===
      '每 100 g · 蛋白质 2.8 g · 碳水 25.9 g · 脂肪 0.3 g',
    '刷新后编辑后的营养素应保留',
  );
  assert((await page.getByTestId('food-empty').count()) === 0, '刷新后不应退回空状态');
  await calcTab.click();
  await page.getByTestId('trend-card').waitFor({ state: 'visible' });
  console.log('✓ 食物栏目：表单校验、添加、编辑、删除、按最新排序、深色截图与本地持久化正常');

  // 9.9 我的栏目：数据概览、导出下载、导入校验 / 确认 / 覆盖、清空确认、计算页重载、深浅主题与空数据导出
  const mineContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    colorScheme: 'dark',
  });
  await mockUpdateManifestRoute(mineContext);
  const mineSeed = {
    records: {
      [twoDaysAgo]: { weight: 152.6, breakfast: true, lunch: true },
      [yesterday]: { weight: 151.8, dinner: true },
      [today]: { cardio: true },
    },
    diet: {
      defaultWindowStart: '10:00',
      days: {
        [yesterday]: { windowStart: '10:00', meals: { dinner: '18:00' } },
        [today]: { windowStart: '10:00', meals: { breakfast: '10:30', lunch: '12:15' } },
      },
    },
    foods: [
      { id: 'food-a', name: '鸡胸肉', protein: 20.5, carbs: 0, fat: 5 },
      { id: 'food-b', name: '米饭', protein: 2.6, carbs: 25.9, fat: 0.3 },
    ],
    settings: {
      bmiHeight: '168.5',
      macroRates: { protein: '1.2' },
      homeRange: { mode: 'recent', days: 30 },
      dietRange: { mode: 'recent', days: 7 },
    },
  };
  await mineContext.addInitScript(
    ({ seed }) => {
      if (window.localStorage.getItem('qoder:seed:v1') !== null) return;
      window.localStorage.setItem('qoder:records:v1', JSON.stringify(seed.records));
      window.localStorage.setItem('qoder:diet:v1', JSON.stringify(seed.diet));
      window.localStorage.setItem('qoder:foods:v1', JSON.stringify(seed.foods));
      window.localStorage.setItem('qoder:bmi-height:v1', JSON.stringify(seed.settings.bmiHeight));
      window.localStorage.setItem('qoder:macro-rates:v1', JSON.stringify(seed.settings.macroRates));
      window.localStorage.setItem('qoder:home-range:v1', JSON.stringify(seed.settings.homeRange));
      window.localStorage.setItem('qoder:diet-range:v1', JSON.stringify(seed.settings.dietRange));
      window.localStorage.setItem('qoder:seed:v1', '1');
    },
    { seed: mineSeed },
  );
  const minePage = await mineContext.newPage();
  minePage.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`mine console: ${msg.text()}`);
  });
  minePage.on('pageerror', (err) => errors.push(`mine pageerror: ${err.message}`));
  const waitForMineText = async (testId, expected, timeout = 3000) => {
    await minePage.waitForFunction(
      ({ id, text }) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '') === text,
      { id: testId, text: expected },
      { timeout },
    );
  };
  const chooseImportFile = async (name, content) => {
    const [chooser] = await Promise.all([
      minePage.waitForEvent('filechooser', { timeout: 3000 }),
      minePage.getByTestId('mine-import-button').click(),
    ]);
    await chooser.setFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(content, 'utf8'),
    });
  };
  await minePage.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await minePage.getByTestId(`cell-${today}-weight`).waitFor({ state: 'visible', timeout: 15000 });
  await minePage.getByTestId('tab-mine').click();
  await minePage.getByTestId('mine-screen').waitFor({ state: 'visible' });
  assert((await minePage.getByTestId('tab-mine').getAttribute('aria-selected')) === 'true', '点击后应选中我的栏目');
  assert((await minePage.getByTestId('tab-icon-mine').isVisible()), '我的栏目应显示人像图标');
  assert((await minePage.getByTestId('mine-brand-name').textContent()) === '生命力药水', '我的栏目应显示应用名称');
  assert((await minePage.getByTestId('mine-about-name').textContent()) === '生命力药水', '关于卡片应显示应用名称');
  assert((await minePage.getByTestId('mine-version').textContent()) === '0.30.3', '关于卡片应显示版本号 0.30.3');
  await waitForMineText('mine-update-status', '已是最新版本');
  assert(
    (await styleOf(minePage.getByTestId('mine-update-status'), 'color')) === 'rgb(88, 214, 141)',
    '自动检查更新已是最新版本时状态文字应使用强调色',
  );
  assert(
    ((await minePage.getByTestId('mine-check-update').textContent()) ?? '') === '检查更新',
    '未发现新版本时更新按钮应为“检查更新”',
  );
  assert((await minePage.getByTestId('tab-mine-badge').count()) === 0, '没有新版本时不应显示更新红点');
  const storedUpdateCheckedAt = await minePage.evaluate(() => {
    const raw = window.localStorage.getItem('qoder:update-check:v1');
    return raw === null ? null : JSON.parse(raw);
  });
  assert(
    typeof storedUpdateCheckedAt === 'number' && storedUpdateCheckedAt > 0,
    '自动检查更新成功后应记录上次检查时间',
  );
  assert((await minePage.getByTestId('mine-stat-checkin').textContent()) === '3', '打卡天数应为 3 天');
  assert((await minePage.getByTestId('mine-stat-weight').textContent()) === '2', '体重记录应为 2 条');
  assert((await minePage.getByTestId('mine-stat-meal').textContent()) === '3', '饮食餐次应为 3 餐');
  assert((await minePage.getByTestId('mine-stat-food').textContent()) === '2', '自定义食物应为 2 个');
  assert(
    (await minePage.getByTestId('mine-stat-range').textContent()) === `${twoDaysAgo} 至 ${today}`,
    '记录日期应显示最早至最近日期',
  );
  assert((await minePage.getByTestId('mine-export-button').textContent()) === '导出数据', '应显示导出数据按钮');
  assert((await minePage.getByTestId('mine-import-button').textContent()) === '导入数据', '应显示导入数据按钮');
  assert((await minePage.getByTestId('mine-clear-button').textContent()) === '清空本机数据', '应显示清空本机数据按钮');
  assert((await minePage.getByTestId('mine-status').count()) === 0, '初始不应显示状态提示');
  assert(
    (await styleOf(minePage.getByTestId('mine-export-button-surface'), 'background-color')) === 'rgb(88, 214, 141)',
    '深色模式导出按钮应使用深色主题强调色',
  );
  await minePage.waitForTimeout(300);
  await minePage.screenshot({ path: path.join(outDir, '21-mine-dark.png') });

  // 导出：浏览器下载 JSON 备份文件，内容包含全部数据与设置
  const downloadPromise = minePage.waitForEvent('download', { timeout: 5000 });
  await minePage.getByTestId('mine-export-button').click();
  const download = await downloadPromise;
  const exportFilename = download.suggestedFilename();
  assert(
    /^lifeforce-potion-backup-\d{4}-\d{2}-\d{2}\.json$/.test(exportFilename),
    `导出文件名应包含日期，实际为 ${exportFilename}`,
  );
  const downloadPath = await download.path();
  assert(downloadPath !== null, '应能读取下载文件');
  const exportedText = await fs.promises.readFile(downloadPath, 'utf8');
  const exported = JSON.parse(exportedText);
  assert(
    exported.format === 'lifeforce-potion-backup' && exported.version === 1 && exported.appVersion === '0.30.3',
    '导出文件应包含格式标识、版本与当前应用版本 0.30.3',
  );
  assert(
    typeof exported.exportedAt === 'string' && !Number.isNaN(Date.parse(exported.exportedAt)),
    '导出文件应包含合法的导出时间',
  );
  assert(
    exported.data.records?.[twoDaysAgo]?.weight === 152.6 &&
      exported.data.records?.[twoDaysAgo]?.breakfast === true &&
      exported.data.records?.[yesterday]?.dinner === true &&
      exported.data.records?.[today]?.cardio === true,
    '导出文件应包含全部打卡记录',
  );
  assert(
    exported.data.diet?.days?.[today]?.meals?.breakfast === '10:30' &&
      exported.data.diet?.days?.[yesterday]?.meals?.dinner === '18:00',
    '导出文件应包含全部饮食记录',
  );
  assert(
    Array.isArray(exported.data.foods) &&
      exported.data.foods.length === 2 &&
      exported.data.foods[0]?.name === '鸡胸肉' &&
      exported.data.foods[1]?.name === '米饭',
    '导出文件应包含自定义食物库',
  );
  assert(
    exported.data.settings?.bmiHeight === '168.5' &&
      exported.data.settings?.macroRates?.protein === '1.2' &&
      exported.data.settings?.homeRange?.mode === 'recent' &&
      exported.data.settings?.homeRange?.days === 30 &&
      exported.data.settings?.dietRange?.mode === 'recent' &&
      exported.data.settings?.dietRange?.days === 7,
    '导出文件应包含身高、营养素目标与日期范围设置',
  );
  await waitForMineText('mine-status', `已下载备份文件 ${exportFilename}`);
  assert(
    (await styleOf(minePage.getByTestId('mine-status'), 'color')) === 'rgb(88, 214, 141)',
    '导出成功提示应使用强调色',
  );

  // 导入非法文件：错误提示且不弹确认、不改动现有数据
  await chooseImportFile('broken.json', '{not json');
  await waitForMineText('mine-status', '文件不是有效的 JSON 格式');
  assert(
    (await styleOf(minePage.getByTestId('mine-status'), 'color')) === 'rgb(229, 128, 111)',
    '导入错误提示应使用警示色',
  );
  assert((await minePage.getByTestId('mine-import-confirm-sheet').count()) === 0, '无效文件不应弹出确认面板');
  await chooseImportFile('other.json', '{"format":"other-app"}');
  await waitForMineText('mine-status', '这不是「生命力药水」的备份文件');
  assert((await minePage.getByTestId('mine-stat-checkin').textContent()) === '3', '导入失败后数据应保持不变');
  assert((await minePage.getByTestId('mine-stat-food').textContent()) === '2', '导入失败后食物库应保持不变');

  // 导入合法备份：确认面板展示来源文件、导出时间与内容摘要，取消不覆盖
  const importedData = {
    records: { [fiveDaysAgo]: { weight: 149.2, breakfast: true, dinner: true } },
    diet: {
      defaultWindowStart: '08:00',
      days: {
        [yesterday]: { windowStart: '08:00', meals: { breakfast: '08:15' } },
      },
    },
    foods: [
      { id: 'import-1', name: '导入燕麦', protein: 15, carbs: 60, fat: 7 },
      { id: 'import-2', name: '导入鸡蛋', protein: 13, carbs: 1, fat: 10 },
      { id: 'import-3', name: '导入牛奶', protein: 3, carbs: 5, fat: 4 },
    ],
    settings: {
      bmiHeight: '175',
      macroRates: { protein: '1.5', carbs: '3' },
      homeRange: { mode: 'recent', days: 14 },
      dietRange: { mode: 'recent', days: 30 },
    },
  };
  const importedBackupText = `${JSON.stringify(
    {
      format: 'lifeforce-potion-backup',
      version: 1,
      exportedAt: '2027-01-02T08:00:00.000Z',
      appVersion: '0.30.3',
      data: importedData,
    },
    null,
    2,
  )}\n`;
  const importSheet = minePage.getByTestId('mine-import-confirm-sheet');
  await chooseImportFile('my-backup.json', importedBackupText);
  await importSheet.waitFor({ state: 'visible', timeout: 3000 });
  await minePage.waitForTimeout(320);
  assert(
    (await minePage.getByTestId('mine-import-confirm-title').textContent()) === '导入备份数据',
    '导入确认面板标题应为“导入备份数据”',
  );
  assert(
    (await minePage.getByTestId('mine-import-confirm-message').textContent()) ===
      '导入会覆盖本机现有的全部数据，且无法撤销。',
    '导入确认面板应提示覆盖且无法撤销',
  );
  assert(
    (await minePage.getByTestId('mine-import-confirm-detail-来源文件').textContent()) === 'my-backup.json',
    '导入确认面板应显示来源文件名',
  );
  const exportedTimeLabel = (await minePage.getByTestId('mine-import-confirm-detail-导出时间').textContent()) ?? '';
  assert(
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(exportedTimeLabel),
    `导入确认面板应按本地时间显示导出时间，实际为 ${exportedTimeLabel}`,
  );
  assert(
    (await minePage.getByTestId('mine-import-confirm-detail-备份内容').textContent()) ===
      '打卡 1 天 · 体重 1 条 · 餐次 1 餐 · 食物 3 个',
    '导入确认面板应显示备份内容摘要',
  );
  await minePage.screenshot({ path: path.join(outDir, '22-mine-import-confirm.png') });
  await minePage.getByTestId('mine-import-confirm-cancel').click();
  await importSheet.waitFor({ state: 'hidden', timeout: 3000 });
  assert((await minePage.getByTestId('mine-stat-checkin').textContent()) === '3', '取消导入后数据应保持不变');
  assert((await minePage.getByTestId('mine-stat-food').textContent()) === '2', '取消导入后食物库应保持不变');
  assert((await minePage.getByTestId('mine-status').count()) === 0, '取消导入后不应显示状态提示');

  // 确认导入：覆盖本机全部数据并刷新概览、主页、食物、计算页与本地存储
  await chooseImportFile('my-backup.json', importedBackupText);
  await importSheet.waitFor({ state: 'visible', timeout: 3000 });
  await minePage.getByTestId('mine-import-confirm-confirm').click();
  await importSheet.waitFor({ state: 'hidden', timeout: 3000 });
  await waitForMineText('mine-status', '导入成功：打卡 1 天 · 体重 1 条 · 餐次 1 餐 · 食物 3 个');
  await waitForMineText('mine-stat-checkin', '1');
  assert((await minePage.getByTestId('mine-stat-weight').textContent()) === '1', '导入后体重记录应为 1 条');
  assert((await minePage.getByTestId('mine-stat-meal').textContent()) === '1', '导入后饮食餐次应为 1 餐');
  assert((await minePage.getByTestId('mine-stat-food').textContent()) === '3', '导入后自定义食物应为 3 个');
  assert(
    (await minePage.getByTestId('mine-stat-range').textContent()) === `${fiveDaysAgo} 至 ${yesterday}`,
    '导入后记录日期应更新',
  );
  await minePage.waitForFunction(
    (day) => {
      try {
        const records = JSON.parse(window.localStorage.getItem('qoder:records:v1') ?? 'null');
        const foods = JSON.parse(window.localStorage.getItem('qoder:foods:v1') ?? 'null');
        return (
          records?.[day]?.weight === 149.2 &&
          records?.[day]?.breakfast === true &&
          records?.[day]?.dinner === true &&
          Array.isArray(foods) &&
          foods.length === 3 &&
          JSON.parse(window.localStorage.getItem('qoder:bmi-height:v1') ?? 'null') === '175' &&
          JSON.parse(window.localStorage.getItem('qoder:macro-rates:v1') ?? 'null')?.protein === '1.5' &&
          JSON.parse(window.localStorage.getItem('qoder:home-range:v1') ?? 'null')?.days === 14 &&
          JSON.parse(window.localStorage.getItem('qoder:diet-range:v1') ?? 'null')?.days === 30
        );
      } catch {
        return false;
      }
    },
    fiveDaysAgo,
    { timeout: 3000 },
  );
  const storedAfterImport = await minePage.evaluate(() => ({
    records: JSON.parse(window.localStorage.getItem('qoder:records:v1') ?? 'null'),
    diet: JSON.parse(window.localStorage.getItem('qoder:diet:v1') ?? 'null'),
    foods: JSON.parse(window.localStorage.getItem('qoder:foods:v1') ?? 'null'),
    height: JSON.parse(window.localStorage.getItem('qoder:bmi-height:v1') ?? 'null'),
    macroRates: JSON.parse(window.localStorage.getItem('qoder:macro-rates:v1') ?? 'null'),
    homeRange: JSON.parse(window.localStorage.getItem('qoder:home-range:v1') ?? 'null'),
    dietRange: JSON.parse(window.localStorage.getItem('qoder:diet-range:v1') ?? 'null'),
  }));
  assert(
    JSON.stringify(storedAfterImport.records) === JSON.stringify(importedData.records),
    '导入后打卡记录应整体替换并写入存储',
  );
  assert(
    storedAfterImport.diet?.defaultWindowStart === '08:00' &&
      storedAfterImport.diet?.days?.[yesterday]?.meals?.breakfast === '08:15' &&
      Object.keys(storedAfterImport.diet?.days ?? {}).length === 1,
    '导入后饮食记录应整体替换并写入存储',
  );
  assert(
    storedAfterImport.foods?.length === 3 &&
      storedAfterImport.foods[0]?.name === '导入燕麦' &&
      storedAfterImport.foods[2]?.name === '导入牛奶',
    '导入后食物库应整体替换并写入存储',
  );
  assert(
    storedAfterImport.height === '175' &&
      storedAfterImport.macroRates?.protein === '1.5' &&
      storedAfterImport.macroRates?.carbs === '3' &&
      storedAfterImport.macroRates?.fat === undefined &&
      storedAfterImport.homeRange?.days === 14 &&
      storedAfterImport.dietRange?.days === 30,
    '导入后身高、营养素目标与日期范围设置应覆盖写入存储',
  );

  await minePage.getByTestId('tab-home').click();
  await minePage.getByTestId(`cell-${today}-weight`).waitFor({ state: 'visible' });
  assert(
    (await minePage.getByTestId(`cell-${today}-weight`).textContent()) === '',
    '导入后今天主页体重应为空',
  );
  await minePage.waitForFunction(
    (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent === '149.2',
    `cell-${fiveDaysAgo}-weight`,
    { timeout: 3000 },
  );
  assert(
    (await minePage.getByTestId(`cell-${fiveDaysAgo}-weight`).textContent()) === '149.2' &&
      (await minePage.getByTestId(`cell-${fiveDaysAgo}-breakfast`).textContent()) === '✓' &&
      (await minePage.getByTestId(`cell-${fiveDaysAgo}-dinner`).textContent()) === '✓',
    '导入后主页应立即显示新的体重与打卡',
  );

  await minePage.getByTestId('tab-calc').click();
  await selectCalcFeatureOn(minePage, 'bmi');
  await minePage.getByTestId('bmi-height-input').waitFor({ state: 'visible' });
  await minePage.waitForFunction(
    () =>
      document.querySelector('[data-testid="bmi-height-input"]')?.value === '175' &&
      document.querySelector('[data-testid="bmi-weight-input"]')?.value === '149.2' &&
      document.querySelector('[data-testid="bmi-value"]')?.textContent === '24.4',
    undefined,
    { timeout: 3000 },
  );
  assert(
    (await minePage.getByTestId('bmi-height-input').inputValue()) === '175' &&
      (await minePage.getByTestId('bmi-weight-input').inputValue()) === '149.2' &&
      (await minePage.getByTestId('bmi-value').textContent()) === '24.4',
    '导入后 BMI 计算应立即载入新的身高并按最新体重重算',
  );
  await selectCalcFeatureOn(minePage, 'macro');
  await minePage.getByTestId('macro-card').waitFor({ state: 'visible' });
  await minePage.waitForFunction(
    () =>
      document.querySelector('[data-testid="macro-protein-input"]')?.value === '1.5' &&
      document.querySelector('[data-testid="macro-carbs-input"]')?.value === '3' &&
      document.querySelector('[data-testid="macro-fat-input"]')?.value === '0.6',
    undefined,
    { timeout: 3000 },
  );
  assert(
    (await minePage.getByTestId('macro-protein-input').inputValue()) === '1.5' &&
      (await minePage.getByTestId('macro-carbs-input').inputValue()) === '3' &&
      (await minePage.getByTestId('macro-fat-input').inputValue()) === '0.6',
    '导入后每日营养素目标应立即载入新的每公斤克数，未保存项保持默认值',
  );

  await minePage.getByTestId('tab-food').click();
  await minePage.getByTestId('food-screen').waitFor({ state: 'visible' });
  await minePage.waitForFunction(
    () => document.querySelector('[data-testid="food-name-0"]')?.textContent === '导入燕麦',
    undefined,
    { timeout: 3000 },
  );
  assert(
    (await minePage.locator('[data-testid^="food-row-"]').count()) === 3 &&
      (await minePage.getByTestId('food-name-0').textContent()) === '导入燕麦' &&
      (await minePage.getByTestId('food-name-1').textContent()) === '导入鸡蛋' &&
      (await minePage.getByTestId('food-name-2').textContent()) === '导入牛奶',
    '导入后食物栏目应立即显示新的自定义食物',
  );

  // 清空确认：深色样式截图与取消保留数据
  await minePage.getByTestId('tab-mine').click();
  await minePage.getByTestId('mine-screen').waitFor({ state: 'visible' });
  await minePage.getByTestId('mine-clear-button').click();
  const clearSheet = minePage.getByTestId('mine-clear-confirm-sheet');
  await clearSheet.waitFor({ state: 'visible', timeout: 3000 });
  await minePage.waitForTimeout(320);
  assert(
    (await minePage.getByTestId('mine-clear-confirm-title').textContent()) === '清空本机数据',
    '清空确认面板标题应为“清空本机数据”',
  );
  assert(
    (await minePage.getByTestId('mine-clear-confirm-message').textContent()) ===
      '将删除本机上的全部打卡记录、饮食记录、自定义食物与设置，且无法恢复。建议先导出备份。',
    '清空确认面板应提示删除范围且无法恢复',
  );
  assert(
    (await minePage.getByTestId('mine-clear-confirm-confirm').textContent()) === '确认清空',
    '清空确认按钮应为“确认清空”',
  );
  await minePage.screenshot({ path: path.join(outDir, '23-mine-clear-confirm.png') });
  await minePage.getByTestId('mine-clear-confirm-cancel').click();
  await clearSheet.waitFor({ state: 'hidden', timeout: 3000 });
  assert((await minePage.getByTestId('mine-stat-checkin').textContent()) === '1', '取消清空后数据应保留');
  assert((await minePage.getByTestId('mine-stat-food').textContent()) === '3', '取消清空后食物库应保留');
  assert((await minePage.getByTestId('mine-status').count()) === 0, '取消清空后不应显示状态提示');

  // 浅色主题：我的栏目主题校验与截图
  await minePage.emulateMedia({ colorScheme: 'light' });
  await minePage.waitForTimeout(250);
  assert(
    (await styleOf(minePage.getByTestId('mine-profile-card'), 'background-color')) === 'rgb(255, 255, 255)',
    '浅色模式我的栏目卡片应为白色',
  );
  assert(
    (await styleOf(minePage.getByTestId('mine-brand-name'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式应用名称应为黑色',
  );
  assert(
    (await styleOf(minePage.getByTestId('mine-stat-checkin'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式统计数字应为黑色',
  );
  assert(
    (await styleOf(minePage.getByTestId('mine-export-button-surface'), 'background-color')) === 'rgb(21, 128, 61)',
    '浅色模式导出按钮应使用浅色主题强调色',
  );
  assert(
    (await styleOf(minePage.getByTestId('mine-import-button-surface'), 'background-color')) === 'rgb(247, 249, 248)',
    '浅色模式导入按钮应使用浅色输入框底色',
  );
  assert(
    (await styleOf(minePage.getByTestId('mine-clear-button').getByText('清空本机数据'), 'color')) ===
      'rgb(192, 57, 43)',
    '浅色模式清空按钮文字应使用浅色主题警示色',
  );
  await minePage.getByTestId('mine-screen').evaluate((el) => {
    el.scrollTop = 0;
  });
  await minePage.waitForTimeout(250);
  await minePage.screenshot({ path: path.join(outDir, '24-mine-light.png') });

  // 确认清空：浅色确认面板样式、数据归零与全部存储清理，主页 / 计算页同步刷新
  await minePage.getByTestId('mine-clear-button').click();
  await clearSheet.waitFor({ state: 'visible', timeout: 3000 });
  await minePage.waitForTimeout(320);
  assert(
    (await styleOf(clearSheet, 'background-color')) === 'rgb(255, 255, 255)',
    '浅色模式清空确认面板应为白色背景',
  );
  assert(
    (await styleOf(minePage.getByTestId('mine-clear-confirm-confirm-surface'), 'background-color')) ===
      'rgb(192, 57, 43)',
    '浅色模式危险确认按钮应使用浅色主题警示色',
  );
  await minePage.getByTestId('mine-clear-confirm-confirm').click();
  await clearSheet.waitFor({ state: 'hidden', timeout: 3000 });
  await waitForMineText('mine-status', '已清空本机全部数据');
  assert(
    (await styleOf(minePage.getByTestId('mine-status'), 'color')) === 'rgb(21, 128, 61)',
    '浅色模式清空成功提示应使用深绿色',
  );
  for (const [id, expected] of [
    ['mine-stat-checkin', '0'],
    ['mine-stat-weight', '0'],
    ['mine-stat-meal', '0'],
    ['mine-stat-food', '0'],
  ]) {
    assert((await minePage.getByTestId(id).textContent()) === expected, `清空后 ${id} 应为 ${expected}`);
  }
  assert((await minePage.getByTestId('mine-stat-range').textContent()) === '暂无记录', '清空后记录日期应显示暂无记录');
  await minePage.waitForFunction(
    () => {
      try {
        const records = JSON.parse(window.localStorage.getItem('qoder:records:v1') ?? '{}');
        const foods = JSON.parse(window.localStorage.getItem('qoder:foods:v1') ?? '[]');
        const diet = JSON.parse(window.localStorage.getItem('qoder:diet:v1') ?? 'null');
        return (
          Object.keys(records).length === 0 &&
          foods.length === 0 &&
          (diet === null || Object.keys(diet.days ?? {}).length === 0) &&
          window.localStorage.getItem('qoder:bmi-height:v1') === null &&
          window.localStorage.getItem('qoder:macro-rates:v1') === null &&
          window.localStorage.getItem('qoder:home-range:v1') === null &&
          window.localStorage.getItem('qoder:diet-range:v1') === null
        );
      } catch {
        return false;
      }
    },
    undefined,
    { timeout: 3000 },
  );
  assert(
    (await minePage.evaluate(() => window.localStorage.getItem('qoder:bmi-height:v1'))) === null &&
      (await minePage.evaluate(() => window.localStorage.getItem('qoder:macro-rates:v1'))) === null &&
      (await minePage.evaluate(() => window.localStorage.getItem('qoder:home-range:v1'))) === null &&
      (await minePage.evaluate(() => window.localStorage.getItem('qoder:diet-range:v1'))) === null,
    '清空后身高、营养素目标与日期范围存储键应被删除',
  );
  const updateKeyAfterClear = await minePage.evaluate(() => {
    const raw = window.localStorage.getItem('qoder:update-check:v1');
    return raw === null ? null : JSON.parse(raw);
  });
  assert(
    typeof updateKeyAfterClear === 'number' && updateKeyAfterClear > 0,
    '清空用户数据后应保留更新检查时间戳，避免清空后立即重复请求更新清单',
  );

  await minePage.getByTestId('tab-home').click();
  await minePage.getByTestId(`cell-${today}-weight`).waitFor({ state: 'visible' });
  await minePage.waitForFunction(
    (ids) => ids.every((id) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '') === ''),
    [`cell-${today}-weight`, `cell-${fiveDaysAgo}-weight`, `cell-${fiveDaysAgo}-breakfast`, `cell-${fiveDaysAgo}-dinner`],
    { timeout: 3000 },
  );
  assert(
    (await minePage.getByTestId(`cell-${fiveDaysAgo}-weight`).textContent()) === '' &&
      (await minePage.getByTestId(`cell-${fiveDaysAgo}-breakfast`).textContent()) === '',
    '清空后主页打卡与体重应全部清空',
  );

  await minePage.getByTestId('tab-calc').click();
  await selectCalcFeatureOn(minePage, 'bmi');
  await minePage.getByTestId('bmi-height-input').waitFor({ state: 'visible' });
  await minePage.waitForFunction(
    () =>
      document.querySelector('[data-testid="bmi-height-input"]')?.value === '' &&
      document.querySelector('[data-testid="bmi-weight-input"]')?.value === '',
    undefined,
    { timeout: 3000 },
  );
  assert(
    (await minePage.getByTestId('bmi-height-input').inputValue()) === '' &&
      (await minePage.getByTestId('bmi-weight-input').inputValue()) === '',
    '清空后 BMI 计算应恢复为空身高与空体重',
  );
  await selectCalcFeatureOn(minePage, 'macro');
  await minePage.getByTestId('macro-card').waitFor({ state: 'visible' });
  await minePage.waitForFunction(
    () =>
      document.querySelector('[data-testid="macro-protein-input"]')?.value === '0.5' &&
      document.querySelector('[data-testid="macro-carbs-input"]')?.value === '0.8' &&
      document.querySelector('[data-testid="macro-fat-input"]')?.value === '0.6',
    undefined,
    { timeout: 3000 },
  );
  assert(
    (await minePage.getByTestId('macro-protein-input').inputValue()) === '0.5' &&
      (await minePage.getByTestId('macro-carbs-input').inputValue()) === '0.8' &&
      (await minePage.getByTestId('macro-fat-input').inputValue()) === '0.6',
    '清空后每日营养素目标应恢复为默认值',
  );

  // 清空后导出空数据备份仍应成功
  await minePage.getByTestId('tab-mine').click();
  await minePage.getByTestId('mine-screen').waitFor({ state: 'visible' });
  const emptyDownloadPromise = minePage.waitForEvent('download', { timeout: 5000 });
  await minePage.getByTestId('mine-export-button').click();
  const emptyDownload = await emptyDownloadPromise;
  const emptyDownloadPath = await emptyDownload.path();
  assert(emptyDownloadPath !== null, '清空后应能读取下载文件');
  const emptyExported = JSON.parse(await fs.promises.readFile(emptyDownloadPath, 'utf8'));
  assert(
    emptyExported.format === 'lifeforce-potion-backup' &&
      emptyExported.version === 1 &&
      Object.keys(emptyExported.data?.records ?? {}).length === 0 &&
      Object.keys(emptyExported.data?.diet?.days ?? {}).length === 0 &&
      Array.isArray(emptyExported.data?.foods) &&
      emptyExported.data.foods.length === 0 &&
      emptyExported.data?.settings?.bmiHeight === '' &&
      Object.keys(emptyExported.data?.settings?.macroRates ?? {}).length === 0 &&
      emptyExported.data?.settings?.homeRange?.mode === 'recent' &&
      emptyExported.data?.settings?.homeRange?.days === 30 &&
      emptyExported.data?.settings?.dietRange?.mode === 'recent' &&
      emptyExported.data?.settings?.dietRange?.days === 7,
    '清空后导出的备份应为空数据与默认设置',
  );
  await waitForMineText('mine-status', `已下载备份文件 ${emptyDownload.suggestedFilename()}`);
  await mineContext.close();
  console.log('✓ 我的栏目：数据概览、导出下载、导入校验与覆盖确认、清空确认、计算页重载、深浅主题与空数据导出正常');

  // 9.10 左右滑动切换五个栏目：拖动过程页面实时跟手、相邻栏目随拖动滑入、松手切换或回弹、边界不位移、纵向滚动与时间轴拖动不受影响、栏目状态保留
  const tabKeys = ['home', 'diet', 'food', 'calc', 'mine'];
  const waitForSelectedTab = (targetPage, key) =>
    targetPage.waitForFunction(
      (id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-selected') === 'true',
      `tab-${key}`,
      { timeout: 3000 },
    );
  const assertOnlySelectedTab = async (targetPage, expected) => {
    for (const key of tabKeys) {
      const selected = await targetPage.getByTestId(`tab-${key}`).getAttribute('aria-selected');
      assert(
        (selected === 'true') === (key === expected),
        `当前应仅选中 ${expected} 栏目，实际 ${key} 的 aria-selected 为 ${selected}`,
      );
    }
  };
  const readHomeDietIcons = (targetPage) =>
    targetPage.evaluate(() => {
      const read = (key) => {
        const overlay = document.querySelector(`[data-testid="tab-icon-active-${key}"]`);
        const scale = document.querySelector(`[data-testid="tab-icon-scale-${key}"]`);
        const label = document.querySelector(`[data-testid="tab-label-${key}"]`);
        const match = /^matrix\(([^,]+)/.exec(
          scale ? window.getComputedStyle(scale).transform : '',
        );
        return {
          opacity: overlay ? Number(window.getComputedStyle(overlay).opacity) : -1,
          scale: match ? Number(match[1]) : 0,
          color: label ? window.getComputedStyle(label).color : '',
        };
      };
      return { home: read('home'), diet: read('diet') };
    });
  const assertTabHighlight = async (targetPage, activeKey, message) => {
    try {
      await targetPage.waitForFunction(
        ({ keys, active }) => {
          const accent = 'rgb(88, 214, 141)';
          const muted = 'rgb(147, 165, 154)';
          return keys.every((key) => {
            const overlay = document.querySelector(`[data-testid="tab-icon-active-${key}"]`);
            const scale = document.querySelector(`[data-testid="tab-icon-scale-${key}"]`);
            const label = document.querySelector(`[data-testid="tab-label-${key}"]`);
            if (!overlay || !scale || !label) return false;
            const opacity = Number(window.getComputedStyle(overlay).opacity);
            const match = /^matrix\(([^,]+)/.exec(window.getComputedStyle(scale).transform);
            const iconScale = match ? Number(match[1]) : 1;
            const color = window.getComputedStyle(label).color;
            return key === active
              ? Math.abs(opacity - 1) < 0.02 &&
                  Math.abs(iconScale - 1.1) < 0.02 &&
                  color === accent
              : opacity < 0.02 && Math.abs(iconScale - 1) < 0.02 && color === muted;
          });
        },
        { keys: tabKeys, active: activeKey },
        { timeout: 3000 },
      );
    } catch {
      throw new Error(`断言失败: ${message}`);
    }
  };
  const swipeBoxOn = async (targetPage) => {
    const box = await targetPage.getByTestId('swipe-pages').boundingBox();
    assert(box !== null, '应能获取栏目滑动容器位置');
    return box;
  };
  const pageBoxOn = async (targetPage, index) => {
    const box = await targetPage.getByTestId(`swipe-page-${index}`).boundingBox();
    assert(box !== null, `应能获取第 ${index} 个栏目的位置`);
    return box;
  };
  const waitForPageAligned = (targetPage, index) =>
    targetPage.waitForFunction(
      (i) => {
        const root = document.querySelector('[data-testid="swipe-pages"]');
        const page = document.querySelector(`[data-testid="swipe-page-${i}"]`);
        if (!root || !page) return false;
        const rootBox = root.getBoundingClientRect();
        const pageBox = page.getBoundingClientRect();
        return Math.abs(pageBox.left - rootBox.left) < 1.5 && Math.abs(pageBox.width - rootBox.width) < 1.5;
      },
      index,
      { timeout: 3000 },
    );
  const swipeGesture = async (targetPage, direction, options = {}) => {
    const {
      distance = 220,
      steps = 8,
      stepDelay = 0,
      yRatio = 0.5,
      settleDelay = 360,
      afterStep,
      beforeRelease,
    } = options;
    const box = await swipeBoxOn(targetPage);
    const y = Math.round(box.y + box.height * yRatio);
    const sign = direction === 'left' ? -1 : 1;
    const startX = Math.round(sign < 0 ? box.x + box.width - 48 : box.x + 48);
    const endX = Math.round(startX + sign * distance);
    await targetPage.mouse.move(startX, y);
    await targetPage.mouse.down();
    for (let index = 1; index <= steps; index += 1) {
      const x = Math.round(startX + ((endX - startX) * index) / steps);
      await targetPage.mouse.move(x, y);
      if (stepDelay > 0) await targetPage.waitForTimeout(stepDelay);
      if (afterStep) await afterStep({ box, index, x, dx: x - startX });
    }
    if (stepDelay > 0) await targetPage.waitForTimeout(stepDelay);
    if (beforeRelease) await beforeRelease({ box, startX, endX, y, sign });
    await targetPage.mouse.up();
    await targetPage.waitForTimeout(settleDelay);
  };

  const swipeContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    colorScheme: 'dark',
  });
  await mockUpdateManifestRoute(swipeContext);
  const swipePage = await swipeContext.newPage();
  swipePage.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`swipe console: ${msg.text()}`);
  });
  swipePage.on('pageerror', (err) => errors.push(`swipe pageerror: ${err.message}`));
  await swipePage.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  // 桌面浏览器鼠标拖动会触发原生文本选择与 dragstart，干扰手势模拟；仅测试页面禁用选择，移动端触摸不受影响
  await swipePage.addStyleTag({
    content: '[data-testid="swipe-pages"], [data-testid="swipe-pages"] * { -webkit-user-select: none !important; user-select: none !important; }',
  });
  await swipePage.getByTestId(`cell-${today}-weight`).waitFor({ state: 'visible', timeout: 15000 });
  await assertOnlySelectedTab(swipePage, 'home');
  await waitForPageAligned(swipePage, 0);

  // 首页右滑（边界）：按住拖动时整条轨道都不移动，松手仍停在主页
  await swipeGesture(swipePage, 'right', {
    beforeRelease: async ({ box }) => {
      const home = await pageBoxOn(swipePage, 0);
      const diet = await pageBoxOn(swipePage, 1);
      assert(Math.abs(home.x - box.x) < 0.6, '首栏边界右拖时主页不应移动');
      assert(Math.abs(diet.x - (box.x + box.width)) < 0.6, '首栏边界右拖时相邻栏目不应露出');
      await assertOnlySelectedTab(swipePage, 'home');
    },
  });
  await assertOnlySelectedTab(swipePage, 'home');
  await waitForPageAligned(swipePage, 0);

  // 按住向左拖动：主页实时跟随手指左移，饮食页紧贴主页从右侧一起滑入并部分可见
  let leftDragOffset = 0;
  await swipeGesture(swipePage, 'left', {
    distance: 150,
    steps: 10,
    stepDelay: 30,
    settleDelay: 0,
    afterStep: async ({ box, index }) => {
      const home = await pageBoxOn(swipePage, 0);
      const offset = box.x - home.x;
      assert(offset >= -0.6, `左拖第 ${index} 步主页不应向反方向移动，实际位移 ${offset}`);
      assert(
        offset >= leftDragOffset - 0.6,
        `左拖第 ${index} 步主页位移应持续向前，上一步 ${leftDragOffset}，当前 ${offset}`,
      );
      leftDragOffset = offset;
    },
    beforeRelease: async ({ box }) => {
      const home = await pageBoxOn(swipePage, 0);
      const diet = await pageBoxOn(swipePage, 1);
      const offset = box.x - home.x;
      assert(offset >= 105 && offset <= 130, `按住左拖时主页应随手指实时左移，实际位移 ${offset}`);
      assert(
        Math.abs(diet.x - home.x - box.width) < 1,
        '饮食页应紧贴主页一起横向移动，不能与当前页分离',
      );
      assert(
        diet.x > box.x + 20 && diet.x < box.x + box.width - 20,
        `饮食页应随拖动从右侧部分滑入，实际左边位置 ${diet.x}`,
      );
      await assertOnlySelectedTab(swipePage, 'home');
      const dragProgress = offset / box.width;
      const dragIcons = await readHomeDietIcons(swipePage);
      assert(
        Math.abs(dragIcons.home.opacity - (1 - dragProgress)) < 0.04 &&
          Math.abs(dragIcons.diet.opacity - dragProgress) < 0.04,
        `拖动过程中底部图标高亮应同步分页进度，主页 ${dragIcons.home.opacity}、饮食 ${dragIcons.diet.opacity}、进度 ${dragProgress}`,
      );
      assert(
        Math.abs(dragIcons.home.scale - (1 + 0.1 * (1 - dragProgress))) < 0.02 &&
          Math.abs(dragIcons.diet.scale - (1 + 0.1 * dragProgress)) < 0.02,
        `拖动过程中底部图标缩放应同步分页进度，主页 ${dragIcons.home.scale}、饮食 ${dragIcons.diet.scale}`,
      );
      assert(
        dragIcons.home.opacity > 0.6 &&
          dragIcons.home.opacity < 0.8 &&
          dragIcons.diet.opacity > 0.2 &&
          dragIcons.diet.opacity < 0.4,
        '拖动过程中相邻栏目图标应同时呈现过渡中间态',
      );
      assert(
        dragIcons.home.color !== 'rgb(88, 214, 141)' &&
          dragIcons.home.color !== 'rgb(147, 165, 154)' &&
          dragIcons.diet.color !== 'rgb(88, 214, 141)' &&
          dragIcons.diet.color !== 'rgb(147, 165, 154)',
        '拖动过程中底部文字颜色应平滑过渡而非瞬间切换',
      );
      await swipePage.screenshot({ path: path.join(outDir, '28-swipe-drag.png') });
    },
  });
  await waitForSelectedTab(swipePage, 'diet');
  await assertOnlySelectedTab(swipePage, 'diet');
  await waitForPageAligned(swipePage, 1);
  await assertTabHighlight(
    swipePage,
    'diet',
    '滑动切换到饮食栏目后底部图标与文字高亮应仅落在饮食栏目',
  );

  // 在饮食页短距离慢速右拖：饮食页跟随手指右移并露出主页，松手未达阈值回弹到饮食页
  let rightDragOffset = 0;
  await swipeGesture(swipePage, 'right', {
    distance: 80,
    steps: 8,
    stepDelay: 80,
    afterStep: async ({ box, index }) => {
      const diet = await pageBoxOn(swipePage, 1);
      const offset = diet.x - box.x;
      assert(offset >= -0.6, `右拖第 ${index} 步饮食页不应向反方向移动，实际位移 ${offset}`);
      assert(
        offset >= rightDragOffset - 0.6,
        `右拖第 ${index} 步饮食页位移应持续向前，上一步 ${rightDragOffset}，当前 ${offset}`,
      );
      rightDragOffset = offset;
    },
    beforeRelease: async ({ box }) => {
      const diet = await pageBoxOn(swipePage, 1);
      const home = await pageBoxOn(swipePage, 0);
      const offset = diet.x - box.x;
      assert(offset >= 50 && offset <= 70, `短距离慢速右拖时饮食页应跟随手指右移，实际位移 ${offset}`);
      assert(
        Math.abs(diet.x - home.x - box.width) < 1,
        '主页应紧贴饮食页一起横向移动',
      );
      assert(
        home.x > box.x - box.width + 15 && home.x < box.x - 20,
        `主页应随拖动从左侧部分露出，实际左边位置 ${home.x}`,
      );
      await assertOnlySelectedTab(swipePage, 'diet');
      const reboundProgress = offset / box.width;
      const reboundIcons = await readHomeDietIcons(swipePage);
      assert(
        Math.abs(reboundIcons.diet.opacity - (1 - reboundProgress)) < 0.04 &&
          Math.abs(reboundIcons.home.opacity - reboundProgress) < 0.04 &&
          reboundIcons.diet.opacity > 0.75 &&
          reboundIcons.diet.opacity < 0.9 &&
          reboundIcons.home.opacity > 0.1 &&
          reboundIcons.home.opacity < 0.25,
        `未达切换阈值的拖动中底部图标应随页面部分过渡，饮食 ${reboundIcons.diet.opacity}、主页 ${reboundIcons.home.opacity}`,
      );
    },
  });
  await assertOnlySelectedTab(swipePage, 'diet');
  await waitForPageAligned(swipePage, 1);
  await assertTabHighlight(
    swipePage,
    'diet',
    '短距离拖动回弹后底部图标与文字高亮应回到饮食栏目',
  );
  await swipeGesture(swipePage, 'right');
  await waitForSelectedTab(swipePage, 'home');
  await assertOnlySelectedTab(swipePage, 'home');
  await waitForPageAligned(swipePage, 0);
  await assertTabHighlight(swipePage, 'home', '滑动回到主页后底部高亮应回到主页栏目');

  // 纵向拖动与滚轮滚动不触发栏目切换，主页仍可正常滚动，轨道不产生横向偏移
  const homeScrollTopAt = (x, y) =>
    swipePage.evaluate(
      ({ px, py }) => {
        let node = document.elementFromPoint(px, py);
        while (node) {
          const style = window.getComputedStyle(node);
          if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) {
            return { top: node.scrollTop, max: node.scrollHeight - node.clientHeight };
          }
          node = node.parentElement;
        }
        return null;
      },
      { px: x, py: y },
    );
  const verticalBox = await swipeBoxOn(swipePage);
  const verticalX = Math.round(verticalBox.x + verticalBox.width / 2);
  const verticalStartY = Math.round(verticalBox.y + verticalBox.height * 0.62);
  await swipePage.mouse.move(verticalX, verticalStartY);
  await swipePage.mouse.down();
  for (let index = 1; index <= 8; index += 1) {
    await swipePage.mouse.move(verticalX, Math.round(verticalStartY - (verticalBox.height * 0.32 * index) / 8));
  }
  await swipePage.mouse.up();
  await swipePage.waitForTimeout(360);
  await assertOnlySelectedTab(swipePage, 'home');
  await waitForPageAligned(swipePage, 0);
  const homeScrollBefore = await homeScrollTopAt(195, 400);
  assert(homeScrollBefore !== null && homeScrollBefore.max > 0, '主页内容应可纵向滚动');
  await swipePage.mouse.move(195, 400);
  await swipePage.mouse.wheel(0, 240);
  await swipePage.waitForTimeout(300);
  const homeScrollAfter = await homeScrollTopAt(195, 400);
  assert(
    homeScrollAfter !== null && homeScrollAfter.top > homeScrollBefore.top,
    '主页应仍可通过滚轮纵向滚动',
  );
  await assertOnlySelectedTab(swipePage, 'home');
  await waitForPageAligned(swipePage, 0);
  await swipePage.mouse.wheel(0, -1000);
  await swipePage.waitForTimeout(200);

  // 依次左滑：主页 → 饮食 → 食物 → 计算 → 我的，每栏松手后轨道对齐到对应栏目
  for (const target of ['diet', 'food', 'calc', 'mine']) {
    await swipeGesture(swipePage, 'left');
    await waitForSelectedTab(swipePage, target);
    await assertOnlySelectedTab(swipePage, target);
    await waitForPageAligned(swipePage, tabKeys.indexOf(target));
    await assertTabHighlight(swipePage, target, `左滑到 ${target} 栏目后底部高亮应同步切换`);
  }
  await swipePage.getByTestId('mine-screen').waitFor({ state: 'visible' });

  // 末栏继续左滑（边界）：按住拖动时整条轨道都不移动，松手仍停在我的栏目
  await swipeGesture(swipePage, 'left', {
    beforeRelease: async ({ box }) => {
      const mine = await pageBoxOn(swipePage, 4);
      const calc = await pageBoxOn(swipePage, 3);
      assert(Math.abs(mine.x - box.x) < 0.6, '末栏边界左拖时我的页面不应移动');
      assert(Math.abs(calc.x - (box.x - box.width)) < 0.6, '末栏边界左拖时相邻栏目不应露出');
      await assertOnlySelectedTab(swipePage, 'mine');
    },
  });
  await assertOnlySelectedTab(swipePage, 'mine');
  await waitForPageAligned(swipePage, 4);

  // 依次右滑：我的 → 计算 → 食物 → 饮食 → 主页，每栏松手后轨道对齐到对应栏目
  for (const target of ['calc', 'food', 'diet', 'home']) {
    await swipeGesture(swipePage, 'right');
    await waitForSelectedTab(swipePage, target);
    await assertOnlySelectedTab(swipePage, target);
    await waitForPageAligned(swipePage, tabKeys.indexOf(target));
    await assertTabHighlight(swipePage, target, `右滑到 ${target} 栏目后底部高亮应同步切换`);
  }
  await swipeGesture(swipePage, 'right');
  await assertOnlySelectedTab(swipePage, 'home');
  await waitForPageAligned(swipePage, 0);

  // 栏目状态保留：计算栏目选中 BMI 后滑走再滑回仍为 BMI
  await swipeGesture(swipePage, 'left');
  await waitForSelectedTab(swipePage, 'diet');
  await swipeGesture(swipePage, 'left');
  await waitForSelectedTab(swipePage, 'food');
  await swipeGesture(swipePage, 'left');
  await waitForSelectedTab(swipePage, 'calc');
  await selectCalcFeatureOn(swipePage, 'bmi');
  await swipePage.getByTestId('bmi-card').waitFor({ state: 'visible' });
  await swipeGesture(swipePage, 'right');
  await waitForSelectedTab(swipePage, 'food');
  await swipeGesture(swipePage, 'left');
  await waitForSelectedTab(swipePage, 'calc');
  assert(
    (await swipePage.getByTestId('calc-feature-bmi').getAttribute('aria-selected')) === 'true' &&
      (await swipePage.getByTestId('bmi-card').isVisible()),
    '滑动切换栏目后应保留计算栏目选中的 BMI 计算功能',
  );

  // 时间轴拖动保护：在饮食页按住绿色时间段拖动超过切换阈值时只调整进食窗口，不切换栏目
  await swipeGesture(swipePage, 'right');
  await waitForSelectedTab(swipePage, 'food');
  await swipeGesture(swipePage, 'right');
  await waitForSelectedTab(swipePage, 'diet');
  await swipePage.getByTestId('diet-screen').waitFor({ state: 'visible' });
  await dragDietWindow(swipePage, 9, 0, async () => {
    await swipePage.waitForFunction(
      () => document.querySelector('[data-testid="diet-window-start"]')?.textContent === '14:30',
      undefined,
      { timeout: 3000 },
    );
    await assertOnlySelectedTab(swipePage, 'diet');
  });
  await swipePage.waitForFunction(
    () =>
      document.querySelector('[data-testid="diet-window-start"]')?.textContent === '14:30' &&
      document.querySelector('[data-testid="diet-window-end"]')?.textContent === '22:30',
    undefined,
    { timeout: 3000 },
  );
  await assertOnlySelectedTab(swipePage, 'diet');
  await waitForPageAligned(swipePage, 1);

  // 点击底部栏目直接对齐目标页：饮食 → 食物 → 主页
  await swipePage.getByTestId('tab-food').click();
  await waitForSelectedTab(swipePage, 'food');
  await assertOnlySelectedTab(swipePage, 'food');
  await waitForPageAligned(swipePage, 2);
  await assertTabHighlight(swipePage, 'food', '点击底部栏目跳页后底部高亮应平滑落到食物栏目');
  await swipePage.getByTestId('tab-home').click();
  await waitForSelectedTab(swipePage, 'home');
  await assertOnlySelectedTab(swipePage, 'home');
  await waitForPageAligned(swipePage, 0);
  await assertTabHighlight(swipePage, 'home', '点击底部栏目跳页后底部高亮应平滑落到主页栏目');
  await swipeContext.close();
  console.log('✓ 左右滑动切换栏目：页面实时跟手、相邻栏目随拖动滑入、松手切换或回弹、底部图标与文字高亮随滑动进度平滑过渡、边界不位移、五栏顺序切换、纵向滚动与时间轴拖动不受影响、栏目状态保留');

  // 9.11 应用内更新（模拟更新清单）：自动检查、更新红点与弹窗、Web 端安装提示、24 小时节流、手动检查与失败提示
  let updateRouteMode = 'available';
  let updateRouteHits = 0;
  let allowUpdateResourceErrors = false;
  const updateContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    colorScheme: 'dark',
  });
  await updateContext.route('**/latest.json*', (route) => {
    updateRouteHits += 1;
    if (updateRouteMode === 'available') return fulfillJson(route, availableManifest);
    if (updateRouteMode === 'latest') return fulfillJson(route, latestManifest);
    if (updateRouteMode === 'invalid') return fulfillJson(route, { schema: 1 });
    if (updateRouteMode === 'server-error') return fulfillJson(route, { error: 'server error' }, 500);
    return fulfillJson(route, latestManifest);
  });
  const updatePage = await updateContext.newPage();
  updatePage.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (allowUpdateResourceErrors && text.includes('Failed to load resource')) return;
    errors.push(`update console: ${text}`);
  });
  updatePage.on('pageerror', (err) => errors.push(`update pageerror: ${err.message}`));
  const waitForUpdateText = async (testId, expected, timeout = 4000) => {
    await updatePage.waitForFunction(
      ({ id, text }) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '') === text,
      { id: testId, text: expected },
      { timeout },
    );
  };
  await updatePage.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await updatePage.getByTestId(`cell-${today}-weight`).waitFor({ state: 'visible', timeout: 15000 });
  await updatePage.getByTestId('tab-mine-badge').waitFor({ state: 'visible', timeout: 5000 });
  assert(updateRouteHits === 1, `启动时应只自动请求一次更新清单，实际 ${updateRouteHits} 次`);
  assert((await updatePage.getByTestId('tab-home-badge').count()) === 0, '更新红点只应显示在我的栏目');
  await updatePage.getByTestId('tab-mine').click();
  await updatePage.getByTestId('mine-screen').waitFor({ state: 'visible' });
  await waitForUpdateText('mine-update-status', '发现新版本 0.31.0');
  assert(
    (await styleOf(updatePage.getByTestId('mine-update-status'), 'color')) === 'rgb(127, 181, 230)',
    '发现新版本提示应使用信息色',
  );
  assert(
    ((await updatePage.getByTestId('mine-check-update').textContent()) ?? '') === '查看更新',
    '发现新版本后更新按钮应为“查看更新”',
  );
  await scrollCardToTopOn(updatePage, 'mine-about-card', 72);
  await updatePage.screenshot({ path: path.join(outDir, '25-mine-update.png') });

  // 打开更新弹窗：版本信息、更新内容与操作按钮
  await updatePage.getByTestId('mine-check-update').click();
  const updateSheet = updatePage.getByTestId('update-modal-sheet');
  await updateSheet.waitFor({ state: 'visible', timeout: 3000 });
  await updatePage.waitForTimeout(360);
  assert(
    (await updatePage.getByTestId('update-modal-title').textContent()) === '发现新版本 0.31.0',
    '更新弹窗标题应显示新版本号',
  );
  assert(
    (await updatePage.getByTestId('update-modal-meta').textContent()) === '发布于 2027-01-10 · 70.0 MB',
    '更新弹窗应显示 UTC 发布日期与安装包大小',
  );
  const changelogItems = [];
  for (let index = 0; index < availableManifest.changelog.length; index += 1) {
    changelogItems.push(
      await updatePage.getByTestId(`update-modal-changelog-item-${index}`).textContent(),
    );
  }
  assert(
    JSON.stringify(changelogItems) === JSON.stringify(availableManifest.changelog),
    '更新弹窗应按顺序显示全部更新内容',
  );
  assert(
    (await updatePage.getByTestId('update-modal-hint').textContent()) ===
      '下载完成后会自动校验安装包，再由系统安装器完成安装。',
    '更新弹窗应说明下载后校验与系统安装流程',
  );
  assert(
    ((await updatePage.getByTestId('update-modal-confirm').textContent()) ?? '') === '立即更新' &&
      ((await updatePage.getByTestId('update-modal-cancel').textContent()) ?? '') === '稍后',
    '待下载阶段应显示“立即更新”与“稍后”',
  );
  assert(
    (await updatePage.getByTestId('update-modal-permission').count()) === 0,
    '非 Android 环境不应显示安装权限设置入口',
  );
  await updatePage.screenshot({ path: path.join(outDir, '26-update-modal.png') });

  // Web 端点击立即更新：提示仅支持 Android，可重试下载或关闭
  await updatePage.getByTestId('update-modal-confirm').click();
  await waitForUpdateText(
    'update-modal-error',
    '应用内更新仅支持 Android 设备，请前往 GitHub Releases 下载',
  );
  assert(
    (await styleOf(updatePage.getByTestId('update-modal-error'), 'color')) === 'rgb(229, 128, 111)',
    '更新失败提示应使用警示色',
  );
  assert(
    ((await updatePage.getByTestId('update-modal-confirm').textContent()) ?? '') === '重试下载' &&
      ((await updatePage.getByTestId('update-modal-cancel').textContent()) ?? '') === '关闭',
    '下载失败后应显示“重试下载”与“关闭”',
  );
  assert((await updatePage.getByTestId('update-modal-status').count()) === 0, '下载失败后不应显示成功状态');
  await updatePage.screenshot({ path: path.join(outDir, '27-update-error.png') });
  await updatePage.getByTestId('update-modal-cancel').click();
  await updateSheet.waitFor({ state: 'hidden', timeout: 3000 });
  await waitForUpdateText('mine-update-status', '发现新版本 0.31.0');

  // 清空用户数据保留更新检查时间戳，24 小时内重载页面不再自动请求清单
  const stampBeforeClear = await updatePage.evaluate(() => {
    const raw = window.localStorage.getItem('qoder:update-check:v1');
    return raw === null ? null : JSON.parse(raw);
  });
  assert(typeof stampBeforeClear === 'number' && stampBeforeClear > 0, '自动检查成功后应保存检查时间戳');
  await updatePage.getByTestId('mine-clear-button').click();
  await updatePage.getByTestId('mine-clear-confirm-sheet').waitFor({ state: 'visible', timeout: 3000 });
  await updatePage.getByTestId('mine-clear-confirm-confirm').click();
  await updatePage.getByTestId('mine-clear-confirm-sheet').waitFor({ state: 'hidden', timeout: 3000 });
  await waitForUpdateText('mine-status', '已清空本机全部数据');
  await updatePage.waitForFunction(
    () => {
      try {
        const raw = window.localStorage.getItem('qoder:records:v1');
        return raw === null || Object.keys(JSON.parse(raw)).length === 0;
      } catch {
        return false;
      }
    },
    undefined,
    { timeout: 3000 },
  );
  assert(
    (await updatePage.evaluate(() => {
      const raw = window.localStorage.getItem('qoder:update-check:v1');
      return raw === null ? null : JSON.parse(raw);
    })) === stampBeforeClear,
    '清空用户数据后更新检查时间戳应保持不变',
  );
  await updatePage.reload({ waitUntil: 'networkidle' });
  await updatePage.getByTestId(`cell-${today}-weight`).waitFor({ state: 'visible', timeout: 15000 });
  await updatePage.waitForTimeout(900);
  assert(updateRouteHits === 1, `24 小时内重新打开不应再次自动请求更新清单，实际 ${updateRouteHits} 次`);
  assert((await updatePage.getByTestId('tab-mine-badge').count()) === 0, '节流期内重新打开不应显示更新红点');
  await updatePage.getByTestId('tab-mine').click();
  await updatePage.getByTestId('mine-screen').waitFor({ state: 'visible' });
  assert((await updatePage.getByTestId('mine-update-status').count()) === 0, '节流期内重新打开不应显示更新状态');
  assert(
    ((await updatePage.getByTestId('mine-check-update').textContent()) ?? '') === '检查更新',
    '节流期内重新打开后更新按钮应为“检查更新”',
  );

  // 手动检查：已是最新版本
  updateRouteMode = 'latest';
  await updatePage.getByTestId('mine-check-update').click();
  await waitForUpdateText('mine-update-status', '已是最新版本');
  assert(updateRouteHits === 2, `手动检查应重新请求更新清单，实际 ${updateRouteHits} 次`);
  assert(
    (await styleOf(updatePage.getByTestId('mine-update-status'), 'color')) === 'rgb(88, 214, 141)',
    '手动检查已是最新版本应使用强调色提示',
  );
  assert(
    ((await updatePage.getByTestId('mine-check-update').textContent()) ?? '') === '检查更新' &&
      (await updatePage.getByTestId('update-modal-sheet').count()) === 0,
    '已是最新版本时不应弹出更新弹窗',
  );

  // 手动检查：清单格式无效
  updateRouteMode = 'invalid';
  await updatePage.getByTestId('mine-check-update').click();
  await waitForUpdateText('mine-update-status', '更新清单格式无效');
  assert(updateRouteHits === 3, `清单无效时应请求一次更新清单，实际 ${updateRouteHits} 次`);
  assert(
    (await styleOf(updatePage.getByTestId('mine-update-status'), 'color')) === 'rgb(229, 128, 111)',
    '清单无效提示应使用警示色',
  );

  // 手动检查：服务器返回 500
  updateRouteMode = 'server-error';
  allowUpdateResourceErrors = true;
  await updatePage.getByTestId('mine-check-update').click();
  await waitForUpdateText('mine-update-status', '检查更新失败，请稍后重试（500）');
  await updatePage.waitForTimeout(200);
  allowUpdateResourceErrors = false;
  assert(updateRouteHits === 4, `服务端错误时应请求一次更新清单，实际 ${updateRouteHits} 次`);
  assert(
    (await styleOf(updatePage.getByTestId('mine-update-status'), 'color')) === 'rgb(229, 128, 111)',
    '检查更新失败提示应使用警示色',
  );

  // 手动检查：发现新版本时直接打开更新弹窗并显示更新红点
  updateRouteMode = 'available';
  await updatePage.getByTestId('mine-check-update').click();
  await waitForUpdateText('mine-update-status', '发现新版本 0.31.0');
  await updateSheet.waitFor({ state: 'visible', timeout: 3000 });
  await updatePage.waitForTimeout(320);
  assert(updateRouteHits === 5, `手动检查发现新版本应请求一次更新清单，实际 ${updateRouteHits} 次`);
  assert(await updatePage.getByTestId('tab-mine-badge').isVisible(), '手动检查发现新版本后应显示更新红点');
  assert(
    ((await updatePage.getByTestId('update-modal-cancel').textContent()) ?? '') === '稍后',
    '手动发现新版本打开弹窗后应可稍后处理',
  );
  await updatePage.getByTestId('update-modal-cancel').click();
  await updateSheet.waitFor({ state: 'hidden', timeout: 3000 });
  await waitForUpdateText('mine-update-status', '发现新版本 0.31.0');
  assert(
    ((await updatePage.getByTestId('mine-check-update').textContent()) ?? '') === '查看更新',
    '发现新版本后更新按钮应变为“查看更新”',
  );
  await updateContext.close();
  console.log('✓ 应用内更新：自动检查红点与状态、更新弹窗内容、Web 端安装限制提示、清空保留检查时间、24 小时节流、手动检查最新 / 清单无效 / 服务端错误 / 发现新版本均正常');

  // 10. 深浅模式跟随系统：浅色模式白底黑字，可实时切换并恢复深色
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(250);
  assert(
    (await styleOf(appRoot, 'background-color')) === 'rgb(255, 255, 255)',
    '浅色模式页面背景应为白色',
  );
  await selectCalcFeature('trend');
  await page.getByTestId('trend-card').waitFor({ state: 'visible' });
  assert(
    (await styleOf(page.getByTestId('calc-feature-trend').getByText('体重趋势', { exact: true }), 'color')) ===
      'rgb(21, 128, 61)',
    '浅色模式当前选中的功能按钮文字应为深绿色',
  );
  assert(
    (await styleOf(page.getByTestId('calc-feature-macro').getByText('每日营养素', { exact: true }), 'color')) ===
      'rgb(44, 56, 50)',
    '浅色模式未选中的功能按钮文字应为深色次要文字',
  );
  assert(
    (await styleOf(page.getByTestId('trend-card'), 'background-color')) === 'rgb(255, 255, 255)',
    '浅色模式体重趋势卡片背景应为白色',
  );
  assert(
    (await styleOf(page.getByTestId('trend-title'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式体重趋势标题应为黑色',
  );

  // 浅色体重趋势截图
  await scrollCardToTop('trend-card', 320);
  await page.screenshot({ path: path.join(outDir, '10-light-trend.png') });

  // 浅色每日营养素：通过顶部按钮切换后校验主题并截图
  await selectCalcFeature('macro');
  await page.getByTestId('macro-card').waitFor({ state: 'visible' });
  await page.waitForTimeout(240);
  assert(
    (await styleOf(page.getByTestId('macro-card'), 'background-color')) === 'rgb(255, 255, 255)',
    '浅色模式每日营养素卡片背景应为白色',
  );
  assert(
    (await styleOf(page.getByTestId('macro-title'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式每日营养素标题应为黑色',
  );
  assert(
    (await styleOf(page.getByTestId('macro-carbs-input'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式输入文字应为黑色',
  );
  assert(
    (await styleOf(page.getByTestId('calc-feature-macro').getByText('每日营养素', { exact: true }), 'color')) ===
      'rgb(21, 128, 61)',
    '浅色模式选中“每日营养素”按钮文字应为深绿色',
  );
  await scrollCardToTop('macro-card', 72);
  await page.screenshot({ path: path.join(outDir, '08-light-calc.png') });

  // 浅色 BMI 计算：切换后标题保持黑色
  await selectCalcFeature('bmi');
  await page.getByTestId('bmi-card').waitFor({ state: 'visible' });
  await page.waitForTimeout(240);
  assert(
    (await styleOf(page.getByTestId('bmi-title'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式 BMI 标题应为黑色',
  );
  assert(
    (await styleOf(page.getByTestId('calc-feature-bmi').getByText('BMI 计算', { exact: true }), 'color')) ===
      'rgb(21, 128, 61)',
    '浅色模式选中“BMI 计算”按钮文字应为深绿色',
  );

  // 浅色食物栏目截图与主题校验
  await foodTab.click();
  await page.getByTestId('food-screen').waitFor({ state: 'visible' });
  await page.waitForTimeout(300);
  assert(
    (await styleOf(page.getByTestId('food-form-card'), 'background-color')) === 'rgb(255, 255, 255)',
    '浅色模式食物卡片应为白色',
  );
  assert(
    (await styleOf(page.getByTestId('food-form-title'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式食物标题应为黑色',
  );
  assert(
    (await styleOf(page.getByTestId('food-name-0'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式食物名称应为黑色',
  );
  assert(
    (await styleOf(page.getByTestId('food-macros-0'), 'color')) === 'rgb(44, 56, 50)',
    '浅色模式食物营养素摘要应为深色次要文字',
  );
  assert(
    (await styleOf(page.getByTestId('food-delete-0').getByText('删除'), 'color')) === 'rgb(192, 57, 43)',
    '浅色模式删除操作应使用浅色主题警示色',
  );
  assert(
    (await page.getByTestId('food-name-0').textContent()) === '全脂牛奶',
    '浅色模式应保留食物库内容',
  );
  await page.screenshot({ path: path.join(outDir, '20-food-light.png') });

  await page.getByTestId('tab-home').click();
  await cell(today, 'weight').waitFor({ state: 'visible' });
  assert(
    (await styleOf(cell(today, 'weight').getByText('152.6'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式表格体重文字应为黑色',
  );
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, '06-light-home.png') });

  // 浅色日期范围面板截图与主题校验
  await page.getByTestId('home-range-trigger').click();
  await page.getByTestId('range-sheet').waitFor({ state: 'visible' });
  await page.waitForTimeout(320);
  assert(
    (await styleOf(page.getByTestId('range-sheet'), 'background-color')) === 'rgb(255, 255, 255)',
    '浅色模式日期范围面板应为白色背景',
  );
  assert(
    (await styleOf(page.getByTestId('range-days-input'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式天数输入文字应为黑色',
  );
  await page.screenshot({ path: path.join(outDir, '13-light-home-range.png') });
  await page.getByTestId('range-cancel').click();
  await page.getByTestId('range-sheet').waitFor({ state: 'hidden' });

  await cell(today, 'weight').click();
  await page.getByTestId('weight-input').waitFor({ state: 'visible' });
  assert(
    (await styleOf(page.getByTestId('weight-input'), 'background-color')) === 'rgb(247, 249, 248)',
    '浅色模式体重输入框应使用浅色底色',
  );
  assert(
    (await styleOf(page.getByTestId('weight-input'), 'color')) === 'rgb(15, 23, 19)',
    '浅色模式体重输入框文字应为黑色',
  );
  await page.waitForTimeout(320);
  await page.screenshot({ path: path.join(outDir, '07-light-weight-modal.png') });
  await page.getByTestId('weight-cancel').click();
  await page.getByTestId('weight-input').waitFor({ state: 'hidden' });

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(250);
  assert(
    (await styleOf(appRoot, 'background-color')) === 'rgb(13, 19, 16)',
    '切回深色模式后页面背景应恢复深色',
  );
  console.log('✓ 深浅模式跟随系统切换正常：浅色白底黑字、深色保持原主题');

  // 10.5 BMI 全量最新体重：仅存在 30 天以前的体重记录时仍自动带入最新一条，并忽略未来、无体重与无效体重记录
  const oldWeightContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    colorScheme: 'dark',
    timezoneId: 'Asia/Shanghai',
  });
  await mockUpdateManifestRoute(oldWeightContext);
  const oldWeightRecords = {
    [keyOfDay(-60)]: { weight: 160.0 },
    [keyOfDay(-45)]: { weight: 158.8 },
    [keyOfDay(-10)]: { breakfast: true },
    [keyOfDay(-5)]: { weight: 0 },
    [keyOfDay(3)]: { weight: 140.0 },
  };
  await oldWeightContext.addInitScript(
    ({ key, records }) => {
      if (window.localStorage.getItem(key) === null) {
        window.localStorage.setItem(key, JSON.stringify(records));
      }
    },
    { key: 'qoder:records:v1', records: oldWeightRecords },
  );
  const oldWeightPage = await oldWeightContext.newPage();
  oldWeightPage.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`old-weight console: ${msg.text()}`);
  });
  oldWeightPage.on('pageerror', (err) => errors.push(`old-weight pageerror: ${err.message}`));
  await oldWeightPage.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await oldWeightPage.getByTestId(`cell-${today}-weight`).waitFor({ state: 'visible', timeout: 15000 });
  await oldWeightPage.getByTestId('tab-calc').click();
  await selectCalcFeatureOn(oldWeightPage, 'bmi');
  await oldWeightPage.getByTestId('bmi-height-input').waitFor({ state: 'visible' });
  await oldWeightPage.waitForFunction(
    () => document.querySelector('[data-testid="bmi-weight-input"]')?.value === '158.8',
    undefined,
    { timeout: 5000 },
  );
  await scrollCardToTopOn(oldWeightPage, 'bmi-card', 420);
  assert(
    (await oldWeightPage.getByTestId('bmi-weight-input').inputValue()) === '158.8',
    '仅 45 天前有体重记录时，BMI 仍应自动带入全部记录中的最新体重 158.8',
  );
  assert(
    (await oldWeightPage.getByTestId('bmi-height-input').inputValue()) === '',
    '全新设备的身高初始应为空',
  );
  await oldWeightContext.close();
  console.log('✓ BMI 体重从全部记录读取不晚于今天的最新有效体重（超出 30 天仍生效，忽略未来与无效记录）');

  // 11. 跨天场景：身高自动保存，手动体重在次日主页录入后自动获取新值
  const clockContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    colorScheme: 'dark',
    timezoneId: 'Asia/Shanghai',
  });
  await mockUpdateManifestRoute(clockContext);
  const dayOne = '2026-12-29';
  const dayTwo = '2026-12-30';
  await clockContext.addInitScript(
    ({ key, records }) => {
      if (window.localStorage.getItem(key) === null) {
        window.localStorage.setItem(key, JSON.stringify(records));
      }
    },
    { key: 'qoder:records:v1', records: { [dayOne]: { weight: 152.6 } } },
  );
  const clockPage = await clockContext.newPage();
  clockPage.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`clock console: ${msg.text()}`);
  });
  clockPage.on('pageerror', (err) => errors.push(`clock pageerror: ${err.message}`));
  await clockPage.clock.install({ time: new Date('2026-12-29T23:50:00+08:00') });
  await clockPage.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  const clockCell = (dateKey, field) => clockPage.getByTestId(`cell-${dateKey}-${field}`);
  const clockHomeTab = clockPage.getByTestId('tab-home');
  const clockCalcTab = clockPage.getByTestId('tab-calc');
  await clockCell(dayOne, 'weight').waitFor({ state: 'visible', timeout: 15000 });
  assert(
    (await clockCell(dayOne, 'weight').textContent()) === '152.6',
    '跨天场景初始今日体重应为 152.6',
  );

  const clockDietTab = clockPage.getByTestId('tab-diet');
  await clockDietTab.click();
  await clockPage.getByTestId('diet-screen').waitFor({ state: 'visible' });
  assert(
    ((await clockPage.getByTestId('diet-date-label').textContent()) ?? '').includes('12月29日'),
    '跨天场景第一天饮食页应默认显示 12月29日',
  );
  assert(
    (await clockPage.getByTestId('diet-date-today').isVisible()),
    '跨天场景第一天饮食页应显示“今天”标签',
  );
  assert(
    (await clockPage.getByTestId('diet-window-start').textContent()) === '10:00',
    '新设备饮食窗口应默认从 10:00 开始',
  );
  await dragDietWindow(clockPage, 4);
  await clockPage.waitForFunction(
    () => document.querySelector('[data-testid="diet-window-start"]')?.textContent === '12:00',
    undefined,
    { timeout: 3000 },
  );
  await clockPage.waitForFunction(
    () => {
      const raw = window.localStorage.getItem('qoder:diet:v1');
      if (!raw) return false;
      const stored = JSON.parse(raw);
      return stored.defaultWindowStart === '12:00';
    },
    undefined,
    { timeout: 3000 },
  );

  await clockCalcTab.click();
  await selectCalcFeatureOn(clockPage, 'bmi');
  await clockPage.getByTestId('bmi-height-input').waitFor({ state: 'visible' });
  await scrollCardToTopOn(clockPage, 'bmi-card', 420);
  assert(
    (await clockPage.getByTestId('bmi-height-input').inputValue()) === '',
    '全新设备的身高初始应为空',
  );
  await clockPage.getByTestId('bmi-height-input').fill('168.5');
  assert(
    (await clockPage.getByTestId('bmi-weight-input').inputValue()) === '152.6',
    'BMI 体重应自动带入今日体重 152.6',
  );
  await clockPage.getByTestId('bmi-weight-input').fill('140');
  await clockPage.waitForFunction(
    () => document.querySelector('[data-testid="bmi-value"]')?.textContent === '24.7',
    undefined,
    { timeout: 1500 },
  );
  assert(
    (await clockPage.getByTestId('bmi-value').textContent()) === '24.7',
    '168.5cm/140斤应为 BMI 24.7',
  );

  // 跨过零点进入第二天：尚未在主页录入新体重时，手动体重暂时保留
  await clockPage.clock.fastForward(11 * 60 * 1000);
  await clockPage.waitForTimeout(200);
  assert(
    (await clockPage.getByTestId('bmi-weight-input').inputValue()) === '140',
    '跨天后主页尚未录入新体重时应保留原手动体重',
  );

  await clockHomeTab.click();
  await clockCell(dayTwo, 'weight').waitFor({ state: 'visible' });
  assert(
    (await clockCell(dayTwo, 'weight').textContent()) === '',
    '跨天后应自动出现第二天的空白体重行',
  );
  await clockCell(dayTwo, 'weight').click();
  await clockPage.getByTestId('weight-input').waitFor({ state: 'visible' });
  await clockPage.getByTestId('weight-input').fill('151.2');
  await clockPage.getByTestId('weight-save').click();
  await clockPage.getByTestId('weight-input').waitFor({ state: 'hidden' });
  assert(
    (await clockCell(dayTwo, 'weight').textContent()) === '151.2',
    '第二天主页体重应保存为 151.2',
  );

  await clockCalcTab.click();
  assert(
    (await clockPage.getByTestId('calc-feature-bmi').getAttribute('aria-selected')) === 'true',
    '切回计算栏目后应保留选中的 BMI 计算',
  );
  await clockPage.getByTestId('bmi-weight-input').waitFor({ state: 'visible' });
  await scrollCardToTopOn(clockPage, 'bmi-card', 420);
  assert(
    (await clockPage.getByTestId('bmi-weight-input').inputValue()) === '151.2',
    '第二天主页录入新体重后 BMI 体重应自动更新为 151.2',
  );
  await clockPage.waitForFunction(
    () => document.querySelector('[data-testid="bmi-value"]')?.textContent === '26.6',
    undefined,
    { timeout: 1500 },
  );
  assert(
    (await clockPage.getByTestId('bmi-value').textContent()) === '26.6',
    '自动同步新体重后应无需点击按 168.5cm/151.2斤重算为 BMI 26.6',
  );
  assert(
    (await clockPage.getByTestId('bmi-height-input').inputValue()) === '168.5',
    '跨天与自动同步后应保留已输入的身高 168.5',
  );

  // 跨过零点后饮食页自动跟随到新的一天，并沿用上次使用的窗口开始时间
  await clockDietTab.click();
  await clockPage.getByTestId('diet-screen').waitFor({ state: 'visible' });
  await clockPage.waitForFunction(
    () => (document.querySelector('[data-testid="diet-date-label"]')?.textContent ?? '').includes('12月30日'),
    undefined,
    { timeout: 3000 },
  );
  assert(
    (await clockPage.getByTestId('diet-date-today').isVisible()),
    '跨过零点后饮食页应自动停留在新的一天',
  );
  assert(
    (await clockPage.getByTestId('diet-window-start').textContent()) === '12:00',
    '新日期饮食窗口应沿用上次拖动设置的开始时间 12:00',
  );
  await clockContext.close();
  console.log('✓ 身高持久化与次日主页录入后手动体重自动同步正常，饮食页跨天自动进入新一天并沿用窗口开始时间');

  // 12. 减弱动效：系统开启“减弱动态效果”时，打卡与体重弹窗仍正常完成
  const reducedContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await mockUpdateManifestRoute(reducedContext);
  const reducedPage = await reducedContext.newPage();
  reducedPage.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`reduced console: ${msg.text()}`);
  });
  reducedPage.on('pageerror', (err) => errors.push(`reduced pageerror: ${err.message}`));
  await reducedPage.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  const reducedCell = (field) => reducedPage.getByTestId(`cell-${today}-${field}`);
  await reducedCell('weight').waitFor({ state: 'visible', timeout: 15000 });
  await reducedCell('breakfast').click();
  await reducedPage.waitForFunction(
    (id) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '') === '✓',
    `cell-${today}-breakfast`,
    { timeout: 3000 },
  );
  await reducedCell('weight').click();
  await reducedPage.getByTestId('weight-input').waitFor({ state: 'visible' });
  await reducedPage.getByTestId('weight-input').fill('150');
  await reducedPage.getByTestId('weight-save').click();
  await reducedPage.getByTestId('weight-input').waitFor({ state: 'hidden' });
  await reducedPage.waitForFunction(
    (id) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '') === '150.0',
    `cell-${today}-weight`,
    { timeout: 3000 },
  );
  await reducedPage.getByTestId('tab-diet').click();
  await reducedPage.getByTestId('diet-screen').waitFor({ state: 'visible' });
  await reducedPage.getByTestId('diet-meal-breakfast').click();
  await reducedPage.getByTestId('diet-time-sheet').waitFor({ state: 'visible' });
  await reducedPage.getByTestId('diet-time-save').click();
  await reducedPage.getByTestId('diet-time-sheet').waitFor({ state: 'hidden', timeout: 3000 });
  await reducedPage.waitForFunction(
    (id) => {
      const text = document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';
      return text !== '未记录' && /^\d{2}:\d{2}$/.test(text);
    },
    'diet-meal-time-breakfast',
    { timeout: 3000 },
  );
  await swipeGesture(reducedPage, 'left', { settleDelay: 0 });
  await waitForSelectedTab(reducedPage, 'food');
  await waitForPageAligned(reducedPage, 2);
  assert(
    (await styleOf(reducedPage.getByTestId('swipe-pages'), 'opacity')) === '1',
    '减弱动效模式下滑动切换栏目应立即对齐到目标页，不保留半透明过渡',
  );
  const reducedIcons = await reducedPage.evaluate(() => {
    const read = (key) =>
      Number(
        window.getComputedStyle(document.querySelector(`[data-testid="tab-icon-active-${key}"]`))
          .opacity,
      );
    return { home: read('home'), diet: read('diet'), food: read('food') };
  });
  assert(
    reducedIcons.food === 1 && reducedIcons.home === 0 && reducedIcons.diet === 0,
    '减弱动效模式下滑动切换栏目后底部图标高亮应立即对齐目标栏目',
  );
  await swipeGesture(reducedPage, 'right', { settleDelay: 0 });
  await waitForSelectedTab(reducedPage, 'diet');
  await waitForPageAligned(reducedPage, 1);
  const reducedBackIcons = await reducedPage.evaluate(() => ({
    home: Number(
      window.getComputedStyle(document.querySelector('[data-testid="tab-icon-active-home"]'))
        .opacity,
    ),
    diet: Number(
      window.getComputedStyle(document.querySelector('[data-testid="tab-icon-active-diet"]'))
        .opacity,
    ),
    food: Number(
      window.getComputedStyle(document.querySelector('[data-testid="tab-icon-active-food"]'))
        .opacity,
    ),
  }));
  assert(
    reducedBackIcons.diet === 1 && reducedBackIcons.home === 0 && reducedBackIcons.food === 0,
    '减弱动效模式下滑回饮食栏目后底部图标高亮应立即恢复饮食栏目',
  );
  await reducedContext.close();
  console.log('✓ 减弱动效模式下打卡、体重弹窗、饮食时间弹层与左右滑动切换栏目正常');

  assert(errors.length === 0, `页面存在错误: ${errors.join('; ')}`);
  console.log('✓ 全程无控制台错误或页面异常');
} catch (error) {
  failed = true;
  console.error(`✗ ${error.message}`);
} finally {
  await browser.close();
  server.close();
}

process.exit(failed ? 1 : 0);
