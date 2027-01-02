#!/usr/bin/env node
// 更新清单生成脚本：读取已签名 APK，计算文件大小与 SHA-256，并输出应用内更新使用的 latest.json；不负责上传或发布，也不修改仓库内版本配置。
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_SLUG = 'joah9806/qoder-weight-record';
const MAX_APK_BYTES = 500 * 1024 * 1024;
const MAX_CHANGELOG_ITEMS = 20;
const MAX_CHANGELOG_ITEM_LENGTH = 200;
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const USAGE = `用法：
  node scripts/make-update-manifest.mjs --apk <path> --changelog <text> [--changelog <text> ...] [options]

必填：
  --apk <path>            已签名 APK 文件路径
  --changelog <text>      更新说明条目，可重复传递多次（1-${MAX_CHANGELOG_ITEMS} 条，每条不超过 ${MAX_CHANGELOG_ITEM_LENGTH} 字）

可选：
  --version <x.y.z>       版本号，默认读取 package.json
  --version-code <int>    Android versionCode，默认读取 app.json
  --published-at <iso>    发布时间（ISO 8601），默认当前时间
  --tag <tag>             默认下载地址使用的 Git 标签，默认 v<version>
  --url <https-url>       APK 下载地址，可重复传递；不传时使用 GitHub Release 默认地址
  --out <path>            输出文件路径，默认 release/latest.json
  --help                  显示本帮助`;

function parseArgs(argv) {
  const args = { changelogs: [], urls: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--help' || token === '-h') {
      args.help = true;
      continue;
    }
    if (!token.startsWith('--')) throw new Error(`无法识别的参数：${token}`);
    let key;
    let value;
    const eq = token.indexOf('=');
    if (eq !== -1) {
      key = token.slice(2, eq);
      value = token.slice(eq + 1);
    } else {
      key = token.slice(2);
      if (index + 1 >= argv.length) throw new Error(`参数 --${key} 缺少取值`);
      value = argv[index + 1];
      index += 1;
    }
    if (key === 'changelog') args.changelogs.push(value);
    else if (key === 'url') args.urls.push(value);
    else if (['apk', 'version', 'version-code', 'published-at', 'tag', 'out'].includes(key)) {
      if (args[key] !== undefined) throw new Error(`参数 --${key} 只能指定一次`);
      args[key] = value;
    } else {
      throw new Error(`无法识别的参数：--${key}`);
    }
  }
  return args;
}

function isHttpsUrl(value) {
  if (value.length === 0 || value !== value.trim() || /\s/.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }
  if (args.help) {
    console.log(USAGE);
    return;
  }
  const fail = (message) => {
    console.error(message);
    process.exitCode = 1;
  };
  if (!args.apk) {
    console.error('缺少必填参数 --apk');
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const packageJson = JSON.parse(await readFile(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  const appJson = JSON.parse(await readFile(path.join(REPO_ROOT, 'app.json'), 'utf8'));
  const version = args.version ?? packageJson.version;
  if (typeof version !== 'string' || !SEMVER_RE.test(version)) {
    return fail(`版本号不合法：${version}（应为 X.Y.Z）`);
  }
  const rawVersionCode = args['version-code'] ?? String(appJson.expo?.android?.versionCode ?? '');
  if (!/^[1-9]\d*$/.test(rawVersionCode)) {
    return fail(`versionCode 不合法：${rawVersionCode || '(空)'}`);
  }
  const versionCode = Number.parseInt(rawVersionCode, 10);
  if (!Number.isSafeInteger(versionCode) || versionCode > 2_100_000_000) {
    return fail(`versionCode 超出范围：${rawVersionCode}`);
  }
  const publishedAt = args['published-at'] ?? new Date().toISOString();
  if (!ISO_DATE_RE.test(publishedAt) || !Number.isFinite(Date.parse(publishedAt))) {
    return fail(`发布时间不合法：${publishedAt}（应为 ISO 8601 时间）`);
  }
  if (args.changelogs.length === 0) {
    return fail('至少需要通过 --changelog 提供一条更新说明');
  }
  if (args.changelogs.length > MAX_CHANGELOG_ITEMS) {
    return fail(`更新说明最多 ${MAX_CHANGELOG_ITEMS} 条`);
  }
  const changelog = [];
  for (const item of args.changelogs) {
    const trimmed = item.trim();
    if (trimmed.length === 0) return fail('更新说明条目不能为空');
    if (trimmed.length > MAX_CHANGELOG_ITEM_LENGTH) {
      return fail(`更新说明条目过长（最多 ${MAX_CHANGELOG_ITEM_LENGTH} 字）：${trimmed.slice(0, 20)}…`);
    }
    changelog.push(trimmed);
  }
  const tag = args.tag ?? `v${version}`;
  const urls =
    args.urls.length > 0
      ? args.urls
      : [`https://github.com/${REPO_SLUG}/releases/download/${tag}/qoder-${version}-android.apk`];
  if (urls.length > 5) return fail('下载地址最多 5 个');
  for (const url of urls) {
    if (!isHttpsUrl(url)) return fail(`下载地址不合法（必须是 https 地址且不含空白）：${url}`);
  }

  const apkPath = path.resolve(process.cwd(), args.apk);
  let apkStat;
  try {
    apkStat = await stat(apkPath);
  } catch {
    return fail(`找不到 APK 文件：${apkPath}`);
  }
  if (!apkStat.isFile()) return fail(`APK 路径不是文件：${apkPath}`);
  if (apkStat.size <= 0) return fail('APK 文件为空');
  if (apkStat.size > MAX_APK_BYTES) return fail('APK 文件超过 500 MB 上限');

  const sha256 = await sha256File(apkPath);
  const manifest = {
    schema: 1,
    version,
    versionCode,
    publishedAt,
    apkSize: apkStat.size,
    sha256,
    changelog,
    urls,
  };
  const outPath = path.resolve(process.cwd(), args.out ?? path.join('release', 'latest.json'));
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`已生成更新清单：${outPath}`);
  console.log(`版本：${manifest.version}（versionCode ${manifest.versionCode}）`);
  console.log(`发布时间：${manifest.publishedAt}`);
  console.log(`APK 大小：${manifest.apkSize} 字节`);
  console.log(`SHA-256：${manifest.sha256}`);
  console.log(`下载地址：${manifest.urls.join(', ')}`);
  console.log(`更新说明：${manifest.changelog.length} 条`);
}

await main();
