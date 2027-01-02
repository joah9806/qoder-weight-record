// 应用更新领域模块：校验更新清单、比较版本号、判断自动检查时机并格式化更新信息；不发起网络请求、不读写文件，也不依赖平台界面。

export const UPDATE_MANIFEST_SCHEMA = 1;
export const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const MAX_UPDATE_MANIFEST_BYTES = 64 * 1024;
export const MAX_UPDATE_APK_BYTES = 500 * 1024 * 1024;
export const MAX_UPDATE_URLS = 5;
export const MAX_UPDATE_CHANGELOG_ITEMS = 20;
export const MAX_UPDATE_CHANGELOG_ITEM_LENGTH = 200;

export type UpdateManifest = {
  schema: 1;
  version: string;
  versionCode: number;
  publishedAt: string;
  apkSize: number;
  sha256: string;
  changelog: string[];
  urls: string[];
};

export type AppVersionInfo = {
  version: string;
  versionCode: number;
};

export type UpdateManifestParseResult =
  | { ok: true; manifest: UpdateManifest }
  | { ok: false; message: string };

export const UPDATE_MESSAGES = {
  invalidManifest: '更新清单格式无效',
  network: '网络连接失败，请检查网络后重试',
  timeout: '检查更新超时，请稍后重试',
  checkFailed: '检查更新失败，请稍后重试',
  downloadFailed: '下载失败，请检查网络后重试',
  verifyFailed: '安装包校验失败，请重试',
  cancelled: '已取消下载',
  unsupported: '应用内更新仅支持 Android 设备，请前往 GitHub Releases 下载',
  installFailed: '无法调起系统安装器，请允许“生命力药水”安装应用后重试',
  permissionFailed: '无法打开安装权限设置，请手动在系统设置中允许安装未知应用',
} as const;

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const ISO_DATE_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

export function parseSemver(version: string): [number, number, number] | null {
  const match = SEMVER_RE.exec(version);
  if (!match) return null;
  const parts: [number, number, number] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return parts.every((part) => Number.isSafeInteger(part)) ? parts : null;
}

// 仅比较 X.Y.Z 三段数字版本，任一方非法时返回 null
export function compareVersions(a: string, b: string): number | null {
  const left = parseSemver(a);
  const right = parseSemver(b);
  if (!left || !right) return null;
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] > right[index] ? 1 : -1;
  }
  return 0;
}

// 版本号与 versionCode 同时高于当前安装包才提示更新，避免系统安装器拒绝降级
export function isUpdateAvailable(manifest: UpdateManifest, current: AppVersionInfo): boolean {
  const order = compareVersions(manifest.version, current.version);
  return order !== null && order > 0 && manifest.versionCode > current.versionCode;
}

// 距上次成功检查不足 24 小时则跳过自动检查；时钟回拨按到期处理
export function isUpdateCheckDue(
  lastCheckedAt: number | null | undefined,
  now: number,
  intervalMs: number = UPDATE_CHECK_INTERVAL_MS,
): boolean {
  if (lastCheckedAt === null || lastCheckedAt === undefined) return true;
  if (!Number.isFinite(lastCheckedAt) || lastCheckedAt <= 0) return true;
  if (!Number.isFinite(now)) return true;
  const elapsed = now - lastCheckedAt;
  return elapsed < 0 || elapsed >= intervalMs;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidHttpsUrl(value: string): boolean {
  if (value.length === 0 || value !== value.trim() || /\s/.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function parseUpdateManifest(raw: unknown): UpdateManifestParseResult {
  const fail = (): UpdateManifestParseResult => ({
    ok: false,
    message: UPDATE_MESSAGES.invalidManifest,
  });
  if (!isPlainObject(raw)) return fail();
  if (raw.schema !== UPDATE_MANIFEST_SCHEMA) return fail();
  if (typeof raw.version !== 'string' || parseSemver(raw.version) === null) return fail();
  if (
    typeof raw.versionCode !== 'number' ||
    !Number.isInteger(raw.versionCode) ||
    raw.versionCode < 1 ||
    raw.versionCode > 2_100_000_000
  ) {
    return fail();
  }
  if (
    typeof raw.publishedAt !== 'string' ||
    !ISO_DATE_RE.test(raw.publishedAt) ||
    !Number.isFinite(Date.parse(raw.publishedAt))
  ) {
    return fail();
  }
  if (
    typeof raw.apkSize !== 'number' ||
    !Number.isInteger(raw.apkSize) ||
    raw.apkSize <= 0 ||
    raw.apkSize > MAX_UPDATE_APK_BYTES
  ) {
    return fail();
  }
  if (typeof raw.sha256 !== 'string' || !SHA256_RE.test(raw.sha256)) return fail();
  if (!Array.isArray(raw.urls) || raw.urls.length === 0 || raw.urls.length > MAX_UPDATE_URLS) {
    return fail();
  }
  const urls: string[] = [];
  for (const item of raw.urls) {
    if (typeof item !== 'string' || !isValidHttpsUrl(item)) return fail();
    urls.push(item);
  }
  if (!Array.isArray(raw.changelog) || raw.changelog.length > MAX_UPDATE_CHANGELOG_ITEMS) {
    return fail();
  }
  const changelog: string[] = [];
  for (const item of raw.changelog) {
    if (typeof item !== 'string') return fail();
    const trimmed = item.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_UPDATE_CHANGELOG_ITEM_LENGTH) return fail();
    changelog.push(trimmed);
  }
  return {
    ok: true,
    manifest: {
      schema: UPDATE_MANIFEST_SCHEMA,
      version: raw.version,
      versionCode: raw.versionCode,
      publishedAt: raw.publishedAt,
      apkSize: raw.apkSize,
      sha256: raw.sha256,
      changelog,
      urls,
    },
  };
}

export function formatApkSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// 按清单中的 UTC 日期展示，避免设备时区导致发布日期跨天
export function formatUpdateDate(iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return iso;
  const date = new Date(time);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
