// 数据备份单元测试：覆盖备份生成、序列化、文件名、摘要格式以及导入解析的格式校验、版本校验与数据清洗。
import { describe, expect, it } from 'vitest';
import {
  BACKUP_ERROR_MESSAGES,
  BACKUP_FORMAT,
  BACKUP_VERSION,
  MAX_BACKUP_FILE_BYTES,
  buildBackupFilename,
  createBackup,
  createEmptyBackupData,
  formatBackupExportedAt,
  formatBackupStatsBrief,
  parseBackupText,
  serializeBackup,
  summarizeBackup,
  type BackupData,
} from './backup';

const TODAY = '2027-01-02';

function sampleData(): BackupData {
  return {
    records: {
      '2027-01-01': { weight: 150.2, breakfast: true, lunch: true },
      '2027-01-02': { weight: 149.8, cardio: true },
    },
    diet: {
      defaultWindowStart: '10:00',
      days: {
        '2027-01-02': { windowStart: '10:00', meals: { breakfast: '10:30', dinner: '18:00' } },
      },
    },
    foods: [{ id: 'food-1', name: '鸡胸肉', protein: 20.5, carbs: 0, fat: 5 }],
    settings: {
      bmiHeight: '170.5',
      macroRates: { protein: '1.2', carbs: '2' },
      homeRange: { mode: 'recent', days: 30 },
      dietRange: { mode: 'custom', startDate: '2026-12-20', endDate: '2027-01-02' },
    },
  };
}

function backupWithData(data: unknown): string {
  return JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: '2027-01-02T08:00:00.000Z',
    appVersion: '0.28.0',
    data,
  });
}

describe('备份生成与序列化', () => {
  it('创建的备份包含格式标识、版本、导出时间与应用版本', () => {
    const exportedAt = new Date('2027-01-02T08:00:00.000Z');
    const backup = createBackup(sampleData(), { exportedAt, appVersion: '0.28.0' });
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(backup.exportedAt).toBe('2027-01-02T08:00:00.000Z');
    expect(backup.appVersion).toBe('0.28.0');
    expect(backup.data).toEqual(sampleData());
  });

  it('序列化输出带缩进的 JSON 并以换行结尾', () => {
    const backup = createBackup(sampleData(), {
      exportedAt: new Date('2027-01-02T08:00:00.000Z'),
      appVersion: '0.28.0',
    });
    const text = serializeBackup(backup);
    expect(text.endsWith('\n')).toBe(true);
    expect(text).toContain('\n  "format": "lifeforce-potion-backup"');
    expect(parseBackupText(text, TODAY)).toMatchObject({ ok: true });
  });

  it('导出文件名包含本地日期', () => {
    expect(buildBackupFilename(new Date(2027, 0, 2, 23, 30))).toBe(
      'lifeforce-potion-backup-2027-01-02.json',
    );
    expect(buildBackupFilename(new Date(2026, 11, 31))).toBe(
      'lifeforce-potion-backup-2026-12-31.json',
    );
  });

  it('汇总备份中的数据概览与元信息', () => {
    const backup = createBackup(sampleData(), {
      exportedAt: new Date('2027-01-02T08:00:00.000Z'),
      appVersion: '0.28.0',
    });
    expect(summarizeBackup(backup)).toEqual({
      checkinDays: 2,
      weightCount: 2,
      mealCount: 2,
      foodCount: 1,
      earliestDate: '2027-01-01',
      latestDate: '2027-01-02',
      exportedAt: '2027-01-02T08:00:00.000Z',
      appVersion: '0.28.0',
    });
  });

  it('空数据备份可正常导出与导入', () => {
    const backup = createBackup(createEmptyBackupData(), {
      exportedAt: new Date('2027-01-02T08:00:00.000Z'),
      appVersion: '0.28.0',
    });
    const result = parseBackupText(serializeBackup(backup), TODAY);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.summary.checkinDays).toBe(0);
      expect(result.backup.data).toEqual(createEmptyBackupData());
    }
  });

  it('格式化导出时间与统计摘要', () => {
    const local = new Date(2027, 0, 2, 8, 5).toISOString();
    expect(formatBackupExportedAt(local)).toBe('2027-01-02 08:05');
    expect(formatBackupExportedAt('not-a-date')).toBeNull();
    expect(formatBackupExportedAt(null)).toBeNull();
    expect(
      formatBackupStatsBrief({
        checkinDays: 2,
        weightCount: 2,
        mealCount: 2,
        foodCount: 1,
      }),
    ).toBe('打卡 2 天 · 体重 2 条 · 餐次 2 餐 · 食物 1 个');
  });
});

describe('备份解析与导入', () => {
  it('完整备份往返解析后数据保持一致', () => {
    const backup = createBackup(sampleData(), {
      exportedAt: new Date('2027-01-02T08:00:00.000Z'),
      appVersion: '0.28.0',
    });
    const result = parseBackupText(serializeBackup(backup), TODAY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup).toEqual(backup);
    expect(result.summary).toMatchObject({
      checkinDays: 2,
      weightCount: 2,
      mealCount: 2,
      foodCount: 1,
      appVersion: '0.28.0',
    });
  });

  it('允许文件开头带 UTF-8 BOM', () => {
    const text = `\uFEFF${backupWithData({ records: { '2027-01-01': { weight: 150 } } })}`;
    const result = parseBackupText(text, TODAY);
    expect(result.ok).toBe(true);
  });

  it('拒绝无效 JSON 与非本应用备份文件', () => {
    expect(parseBackupText('{broken', TODAY)).toEqual({
      ok: false,
      message: BACKUP_ERROR_MESSAGES.invalidJson,
    });
    expect(parseBackupText('[]', TODAY)).toEqual({
      ok: false,
      message: BACKUP_ERROR_MESSAGES.notBackup,
    });
    expect(parseBackupText('{"format":"other"}', TODAY)).toEqual({
      ok: false,
      message: BACKUP_ERROR_MESSAGES.notBackup,
    });
    expect(
      parseBackupText(
        JSON.stringify({ format: BACKUP_FORMAT, version: '1', data: {} }),
        TODAY,
      ),
    ).toEqual({ ok: false, message: BACKUP_ERROR_MESSAGES.notBackup });
    expect(
      parseBackupText(JSON.stringify({ format: BACKUP_FORMAT, version: 0, data: {} }), TODAY),
    ).toEqual({ ok: false, message: BACKUP_ERROR_MESSAGES.notBackup });
  });

  it('拒绝高于当前支持版本的备份文件', () => {
    const text = JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION + 1, data: {} });
    expect(parseBackupText(text, TODAY)).toEqual({
      ok: false,
      message: BACKUP_ERROR_MESSAGES.unsupportedVersion,
    });
  });

  it('拒绝缺少数据或分区结构错误的备份', () => {
    expect(parseBackupText(backupWithData(null), TODAY)).toEqual({
      ok: false,
      message: BACKUP_ERROR_MESSAGES.brokenData,
    });
    expect(parseBackupText(backupWithData({}), TODAY)).toEqual({
      ok: false,
      message: BACKUP_ERROR_MESSAGES.brokenData,
    });
    for (const data of [
      { records: [] },
      { diet: 'bad' },
      { foods: {} },
      { settings: 'bad' },
      { settings: [] },
    ]) {
      expect(parseBackupText(backupWithData(data), TODAY)).toEqual({
        ok: false,
        message: BACKUP_ERROR_MESSAGES.brokenData,
      });
    }
  });

  it('拒绝超过大小限制的备份文本', () => {
    const text = 'x'.repeat(MAX_BACKUP_FILE_BYTES + 1);
    expect(parseBackupText(text, TODAY)).toEqual({
      ok: false,
      message: BACKUP_ERROR_MESSAGES.tooLarge,
    });
  });

  it('只提供部分分区时其余分区回退为空数据与默认设置', () => {
    const result = parseBackupText(
      backupWithData({ records: { '2027-01-01': { weight: 150.5 } } }),
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.data).toEqual({
      records: { '2027-01-01': { weight: 150.5 } },
      diet: { days: {}, defaultWindowStart: '10:00' },
      foods: [],
      settings: {
        bmiHeight: '',
        macroRates: {},
        homeRange: { mode: 'recent', days: 30 },
        dietRange: { mode: 'recent', days: 7 },
      },
    });
    expect(result.backup.exportedAt).toBe('2027-01-02T08:00:00.000Z');
    expect(result.backup.appVersion).toBe('0.28.0');
  });

  it('导入时清洗非法记录、饮食、食物与设置', () => {
    const data = {
      records: {
        '2027-01-01': { weight: 150.26, breakfast: true, lunch: false, extra: 'x' },
        '2027-01-02': { weight: 0, cardio: true },
        'bad-date': { weight: 150 },
        '2027-02-30': { weight: 150 },
        '2027-01-03': { weight: 1000 },
        '2027-01-04': 'broken',
      },
      diet: {
        defaultWindowStart: '08:00',
        days: {
          '2027-01-01': { windowStart: '09:00', meals: { breakfast: '09:15', lunch: '25:99' } },
          '2027-01-02': { windowStart: '09:30', meals: { dinner: '18:00' } },
          '2027-01-03': { windowStart: '09:20', meals: { dinner: '18:00' } },
          'bad': { windowStart: '10:00', meals: { dinner: '18:00' } },
        },
      },
      foods: [
        { id: 'ok', name: ' 米饭 ', protein: 2.6, carbs: 25.9, fat: 0.3 },
        { id: 'bad', name: '', protein: 1, carbs: 1, fat: 1 },
        { id: 'bad2', name: '爆表', protein: 60, carbs: 50, fat: 10 },
      ],
      settings: {
        bmiHeight: ' 170 ',
        macroRates: { protein: '1.5', carbs: 'bad', fat: '30', extra: '1' },
        homeRange: { mode: 'recent', days: 14 },
        dietRange: { mode: 'custom', startDate: '2026-12-20', endDate: '2027-01-02' },
      },
    };
    const result = parseBackupText(backupWithData(data), TODAY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.data).toEqual({
      records: {
        '2027-01-01': { weight: 150.3, breakfast: true },
        '2027-01-02': { cardio: true },
      },
      diet: {
        defaultWindowStart: '08:00',
        days: {
          '2027-01-01': { windowStart: '09:00', meals: { breakfast: '09:15' } },
          '2027-01-02': { windowStart: '09:30', meals: { dinner: '18:00' } },
        },
      },
      foods: [{ id: 'ok', name: '米饭', protein: 2.6, carbs: 25.9, fat: 0.3 }],
      settings: {
        bmiHeight: '170',
        macroRates: { protein: '1.5' },
        homeRange: { mode: 'recent', days: 14 },
        dietRange: { mode: 'custom', startDate: '2026-12-20', endDate: '2027-01-02' },
      },
    });
    expect(result.summary).toMatchObject({
      checkinDays: 2,
      weightCount: 1,
      mealCount: 2,
      foodCount: 1,
      earliestDate: '2027-01-01',
      latestDate: '2027-01-02',
    });
  });

  it('设置中的非法日期范围与身高回退为默认值', () => {
    const data = {
      settings: {
        bmiHeight: '20',
        macroRates: [],
        homeRange: { mode: 'custom', startDate: '2027-01-05', endDate: '2027-01-01' },
        dietRange: 'bad',
      },
    };
    const result = parseBackupText(backupWithData(data), TODAY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.data.settings).toEqual({
      bmiHeight: '',
      macroRates: {},
      homeRange: { mode: 'recent', days: 30 },
      dietRange: { mode: 'recent', days: 7 },
    });
  });

  it('缺少导出时间与应用版本时摘要元信息为 null', () => {
    const text = JSON.stringify({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      data: { foods: [] },
    });
    const result = parseBackupText(text, TODAY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.exportedAt).toBe('');
    expect(result.summary.exportedAt).toBeNull();
    expect(result.summary.appVersion).toBeNull();
  });
});
