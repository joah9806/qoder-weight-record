// 数据备份领域模块：定义备份文件格式，负责生成备份、严格校验并解析导入内容、生成文件摘要与备份文件名；不涉及界面、文件读写与本地存储。
import { parseHeightInput } from './bmi';
import {
  DEFAULT_HOME_RANGE,
  parseDateRangeSelection,
  type DateRangeSelection,
} from './dateRange';
import {
  DEFAULT_DIET_RANGE,
  EMPTY_DIET_DATA,
  parseDietData,
  type DietData,
} from './diet';
import { parseFoodList, type FoodItem } from './foods';
import { MACRO_KEYS, parsePerKgInput, type MacroKey } from './macros';
import { parseRecordsMap, type RecordsMap } from './records';
import { calculateHealthStats, type HealthStats } from './stats';

export const BACKUP_FORMAT = 'lifeforce-potion-backup';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_FILE_BYTES = 2 * 1024 * 1024;

export type BackupSettings = {
  bmiHeight: string;
  macroRates: Partial<Record<MacroKey, string>>;
  homeRange: DateRangeSelection;
  dietRange: DateRangeSelection;
};

export type BackupData = {
  records: RecordsMap;
  diet: DietData;
  foods: FoodItem[];
  settings: BackupSettings;
};

export type BackupFile = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  appVersion: string;
  data: BackupData;
};

export type BackupSummary = HealthStats & {
  exportedAt: string | null;
  appVersion: string | null;
};

export type BackupParseResult =
  | { ok: true; backup: BackupFile; summary: BackupSummary }
  | { ok: false; message: string };

export const BACKUP_ERROR_MESSAGES = {
  invalidJson: '文件不是有效的 JSON 格式',
  notBackup: '这不是「生命力药水」的备份文件',
  unsupportedVersion: '备份文件版本过高，请升级应用后再导入',
  brokenData: '备份文件内容不完整或已损坏',
  tooLarge: '备份文件过大，无法导入',
} as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function createDefaultBackupSettings(): BackupSettings {
  return {
    bmiHeight: '',
    macroRates: {},
    homeRange: { ...DEFAULT_HOME_RANGE },
    dietRange: { ...DEFAULT_DIET_RANGE },
  };
}

export function createEmptyBackupData(): BackupData {
  return {
    records: {},
    diet: EMPTY_DIET_DATA,
    foods: [],
    settings: createDefaultBackupSettings(),
  };
}

export function createBackup(
  data: BackupData,
  meta: { exportedAt: Date; appVersion: string },
): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: meta.exportedAt.toISOString(),
    appVersion: meta.appVersion,
    data,
  };
}

export function serializeBackup(backup: BackupFile): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

export function summarizeBackup(backup: BackupFile): BackupSummary {
  const stats = calculateHealthStats(backup.data.records, backup.data.diet, backup.data.foods);
  return {
    ...stats,
    exportedAt: backup.exportedAt === '' ? null : backup.exportedAt,
    appVersion: backup.appVersion === '' ? null : backup.appVersion,
  };
}

export function buildBackupFilename(now: Date): string {
  const dateKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  return `lifeforce-potion-backup-${dateKey}.json`;
}

// 备份导出时间按本地时区显示为 YYYY-MM-DD HH:mm，无法解析时返回 null
export function formatBackupExportedAt(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const dateKey = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  return `${dateKey} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatBackupStatsBrief(stats: Omit<HealthStats, 'earliestDate' | 'latestDate'>): string {
  return `打卡 ${stats.checkinDays} 天 · 体重 ${stats.weightCount} 条 · 餐次 ${stats.mealCount} 餐 · 食物 ${stats.foodCount} 个`;
}

function parseBackupSettings(raw: unknown, today: string): BackupSettings | null {
  if (!isPlainObject(raw)) return null;
  const defaults = createDefaultBackupSettings();

  const rawHeight = raw.bmiHeight;
  const trimmedHeight = typeof rawHeight === 'string' ? rawHeight.trim() : '';
  const bmiHeight =
    trimmedHeight !== '' && parseHeightInput(trimmedHeight) !== null ? trimmedHeight : '';

  const macroRates: Partial<Record<MacroKey, string>> = {};
  if (isPlainObject(raw.macroRates)) {
    for (const key of MACRO_KEYS) {
      const value = raw.macroRates[key];
      if (typeof value !== 'string') continue;
      const trimmed = value.trim();
      if (parsePerKgInput(trimmed) !== null) macroRates[key] = trimmed;
    }
  }

  return {
    bmiHeight,
    macroRates,
    homeRange: parseDateRangeSelection(raw.homeRange, today) ?? defaults.homeRange,
    dietRange: parseDateRangeSelection(raw.dietRange, today) ?? defaults.dietRange,
  };
}

// 解析导入文本：校验格式与版本、错误时返回可展示提示，成功时逐项清洗数据并附带摘要
export function parseBackupText(text: string, today: string): BackupParseResult {
  if (text.length > MAX_BACKUP_FILE_BYTES) {
    return { ok: false, message: BACKUP_ERROR_MESSAGES.tooLarge };
  }
  const normalized = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let parsed: unknown;
  try {
    parsed = JSON.parse(normalized);
  } catch {
    return { ok: false, message: BACKUP_ERROR_MESSAGES.invalidJson };
  }
  if (!isPlainObject(parsed) || parsed.format !== BACKUP_FORMAT) {
    return { ok: false, message: BACKUP_ERROR_MESSAGES.notBackup };
  }
  const version = parsed.version;
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    return { ok: false, message: BACKUP_ERROR_MESSAGES.notBackup };
  }
  if (version > BACKUP_VERSION) {
    return { ok: false, message: BACKUP_ERROR_MESSAGES.unsupportedVersion };
  }
  if (version !== BACKUP_VERSION) {
    return { ok: false, message: BACKUP_ERROR_MESSAGES.notBackup };
  }
  if (!isPlainObject(parsed.data)) {
    return { ok: false, message: BACKUP_ERROR_MESSAGES.brokenData };
  }

  const rawData = parsed.data;
  const hasRecords = rawData.records !== undefined;
  const hasDiet = rawData.diet !== undefined;
  const hasFoods = rawData.foods !== undefined;
  const hasSettings = rawData.settings !== undefined;
  if (!hasRecords && !hasDiet && !hasFoods && !hasSettings) {
    return { ok: false, message: BACKUP_ERROR_MESSAGES.brokenData };
  }

  let records: RecordsMap = {};
  if (hasRecords) {
    if (!isPlainObject(rawData.records)) {
      return { ok: false, message: BACKUP_ERROR_MESSAGES.brokenData };
    }
    records = parseRecordsMap(rawData.records);
  }

  let diet: DietData = EMPTY_DIET_DATA;
  if (hasDiet) {
    if (!isPlainObject(rawData.diet)) {
      return { ok: false, message: BACKUP_ERROR_MESSAGES.brokenData };
    }
    diet = parseDietData(rawData.diet);
  }

  let foods: FoodItem[] = [];
  if (hasFoods) {
    if (!Array.isArray(rawData.foods)) {
      return { ok: false, message: BACKUP_ERROR_MESSAGES.brokenData };
    }
    foods = parseFoodList(rawData.foods);
  }

  let settings = createDefaultBackupSettings();
  if (hasSettings) {
    const parsedSettings = parseBackupSettings(rawData.settings, today);
    if (!parsedSettings) {
      return { ok: false, message: BACKUP_ERROR_MESSAGES.brokenData };
    }
    settings = parsedSettings;
  }

  const backup: BackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : '',
    data: { records, diet, foods, settings },
  };
  return { ok: true, backup, summary: summarizeBackup(backup) };
}
