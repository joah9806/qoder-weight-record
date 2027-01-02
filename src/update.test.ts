// 应用更新领域测试：覆盖更新清单校验、版本比较、更新判定、检查节流与展示文本格式化。
import { describe, expect, it } from 'vitest';
import {
  UPDATE_CHECK_INTERVAL_MS,
  compareVersions,
  formatApkSize,
  formatUpdateDate,
  isUpdateAvailable,
  isUpdateCheckDue,
  parseSemver,
  parseUpdateManifest,
  type UpdateManifest,
} from './update';

const validRaw = {
  schema: 1,
  version: '0.30.0',
  versionCode: 3,
  publishedAt: '2027-01-02T08:00:00.000Z',
  apkSize: 73_400_000,
  sha256: 'a'.repeat(64),
  changelog: ['新增功能', '  修复问题  '],
  urls: ['https://github.com/joah9806/qoder-weight-record/releases/download/v0.30.0/qoder-0.30.0-android.apk'],
};

const validManifest: UpdateManifest = {
  schema: 1,
  version: '0.30.0',
  versionCode: 3,
  publishedAt: '2027-01-02T08:00:00.000Z',
  apkSize: 73_400_000,
  sha256: 'a'.repeat(64),
  changelog: ['新增功能', '修复问题'],
  urls: ['https://github.com/joah9806/qoder-weight-record/releases/download/v0.30.0/qoder-0.30.0-android.apk'],
};

describe('版本号解析与比较', () => {
  it('解析标准三段版本号', () => {
    expect(parseSemver('0.29.0')).toEqual([0, 29, 0]);
    expect(parseSemver('12.30.456')).toEqual([12, 30, 456]);
  });

  it('拒绝非标准版本号', () => {
    expect(parseSemver('v0.29.0')).toBeNull();
    expect(parseSemver('0.29')).toBeNull();
    expect(parseSemver('0.29.0-beta')).toBeNull();
    expect(parseSemver('01.2.3')).toBeNull();
    expect(parseSemver('')).toBeNull();
  });

  it('按数值比较版本号', () => {
    expect(compareVersions('0.30.0', '0.29.0')).toBe(1);
    expect(compareVersions('0.29.0', '0.29.0')).toBe(0);
    expect(compareVersions('0.9.0', '0.10.0')).toBe(-1);
    expect(compareVersions('1.0.0', '0.99.99')).toBe(1);
    expect(compareVersions('0.29.0', 'bad')).toBeNull();
  });
});

describe('更新可用性判断', () => {
  it('版本与 versionCode 同时更高才提示更新', () => {
    expect(isUpdateAvailable(validManifest, { version: '0.29.0', versionCode: 2 })).toBe(true);
    expect(isUpdateAvailable(validManifest, { version: '0.30.0', versionCode: 3 })).toBe(false);
    expect(isUpdateAvailable(validManifest, { version: '0.31.0', versionCode: 3 })).toBe(false);
  });

  it('版本更高但 versionCode 未增加不提示更新', () => {
    expect(isUpdateAvailable(validManifest, { version: '0.29.0', versionCode: 3 })).toBe(false);
    expect(isUpdateAvailable(validManifest, { version: '0.29.0', versionCode: 4 })).toBe(false);
  });

  it('Web 回退当前版本 versionCode 为 0 时按版本号判断', () => {
    expect(isUpdateAvailable({ ...validManifest, versionCode: 1 }, { version: '0.29.0', versionCode: 0 })).toBe(
      true,
    );
    expect(isUpdateAvailable({ ...validManifest, version: '0.29.0' }, { version: '0.29.0', versionCode: 0 })).toBe(
      false,
    );
  });
});

describe('自动检查节流', () => {
  it('从未检查或记录非法时应当检查', () => {
    expect(isUpdateCheckDue(null, 1_000_000)).toBe(true);
    expect(isUpdateCheckDue(undefined, 1_000_000)).toBe(true);
    expect(isUpdateCheckDue(0, 1_000_000)).toBe(true);
    expect(isUpdateCheckDue(Number.NaN, 1_000_000)).toBe(true);
  });

  it('24 小时内跳过，满 24 小时或时钟回拨后重新检查', () => {
    const now = 1_000_000_000;
    expect(isUpdateCheckDue(now - 1000, now)).toBe(false);
    expect(isUpdateCheckDue(now - UPDATE_CHECK_INTERVAL_MS + 1, now)).toBe(false);
    expect(isUpdateCheckDue(now - UPDATE_CHECK_INTERVAL_MS, now)).toBe(true);
    expect(isUpdateCheckDue(now + 5000, now)).toBe(true);
  });
});

describe('更新清单校验', () => {
  it('接受合法清单并清洗更新说明首尾空格', () => {
    const result = parseUpdateManifest(validRaw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.manifest).toEqual(validManifest);
    }
  });

  it('接受空更新说明与多条镜像地址', () => {
    const result = parseUpdateManifest({
      ...validRaw,
      changelog: [],
      urls: [validRaw.urls[0], 'https://mirror.example.com/qoder-0.30.0-android.apk'],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.manifest.changelog).toEqual([]);
      expect(result.manifest.urls).toHaveLength(2);
    }
  });

  it('拒绝结构或字段非法的清单', () => {
    const cases: unknown[] = [
      null,
      [],
      'text',
      { ...validRaw, schema: 2 },
      { ...validRaw, version: '0.30' },
      { ...validRaw, versionCode: 0 },
      { ...validRaw, versionCode: 2.5 },
      { ...validRaw, versionCode: '3' },
      { ...validRaw, publishedAt: '2027-01-02' },
      { ...validRaw, publishedAt: '2027-13-99T00:00:00Z' },
      { ...validRaw, apkSize: 0 },
      { ...validRaw, apkSize: -1 },
      { ...validRaw, apkSize: 1.5 },
      { ...validRaw, apkSize: 600 * 1024 * 1024 },
      { ...validRaw, sha256: 'A'.repeat(64) },
      { ...validRaw, sha256: 'a'.repeat(63) },
      { ...validRaw, urls: [] },
      { ...validRaw, urls: ['http://example.com/a.apk'] },
      { ...validRaw, urls: ['https://example.com/a b.apk'] },
      { ...validRaw, urls: ['not-a-url'] },
      { ...validRaw, urls: Array.from({ length: 6 }, (_, i) => `https://example.com/${i}.apk`) },
      { ...validRaw, changelog: '新增' },
      { ...validRaw, changelog: [''] },
      { ...validRaw, changelog: ['   '] },
      { ...validRaw, changelog: [1] },
      { ...validRaw, changelog: ['x'.repeat(201)] },
      { ...validRaw, changelog: Array.from({ length: 21 }, () => '更新') },
    ];
    for (const raw of cases) {
      const result = parseUpdateManifest(raw);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toBe('更新清单格式无效');
    }
  });
});

describe('展示文本格式化', () => {
  it('格式化安装包大小', () => {
    expect(formatApkSize(0)).toBe('0 B');
    expect(formatApkSize(512)).toBe('512 B');
    expect(formatApkSize(2048)).toBe('2 KB');
    expect(formatApkSize(73_400_000)).toBe('70.0 MB');
    expect(formatApkSize(1024 * 1024 - 1)).toBe('1024 KB');
  });

  it('按 UTC 日期格式化发布时间', () => {
    expect(formatUpdateDate('2027-01-02T08:00:00.000Z')).toBe('2027-01-02');
    expect(formatUpdateDate('2027-01-02T23:30:00+08:00')).toBe('2027-01-02');
    expect(formatUpdateDate('2027-01-02T23:30:00-05:00')).toBe('2027-01-03');
    expect(formatUpdateDate('bad')).toBe('bad');
  });
});
