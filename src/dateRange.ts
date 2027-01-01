// 日期范围领域模块：快捷范围、最近天数与自定义起止日期的解析、校验、持久化格式与日期键生成，供主页和饮食概览共用；不涉及界面与存储。
import { RECENT_DAYS } from './config';
import { buildRecentDateKeys, type RecordsMap } from './records';

export type DateRangeSelection =
  | { mode: 'recent'; days: number }
  | { mode: 'all' }
  | { mode: 'custom'; startDate: string; endDate: string };

export type DateRangeDraft = {
  mode: DateRangeSelection['mode'];
  daysText: string;
  startDate: string;
  endDate: string;
};

export type CalendarMonth = { year: number; month: number };

export const MIN_RECENT_DAYS = 1;
export const MAX_RECENT_DAYS = 365;
export const MIN_CUSTOM_DATE = '2000-01-01';

export const RANGE_PRESETS = [
  { key: '7', label: '近7天', days: 7 },
  { key: '30', label: '近30天', days: 30 },
  { key: '90', label: '近90天', days: 90 },
] as const;

export const DEFAULT_HOME_RANGE: DateRangeSelection = { mode: 'recent', days: RECENT_DAYS };

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function parseDateKey(dateKey: string): CalendarMonth & { day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDateKey(dateKey: string): boolean {
  return parseDateKey(dateKey) !== null;
}

// 按自然日平移日期键，使用 UTC 计算避免夏令时导致的日期偏移
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const parts = parseDateKey(dateKey);
  if (!parts) return dateKey;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function shiftCalendarMonth(month: CalendarMonth, deltaMonths: number): CalendarMonth {
  const index = month.year * 12 + (month.month - 1) + deltaMonths;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

// 生成周一到周日排布的 6 行月历日期键，空白格为 null
export function buildCalendarCells(year: number, month: number): (string | null)[] {
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: 42 }, () => null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells[firstWeekday + day - 1] = `${year}-${pad2(month)}-${pad2(day)}`;
  }
  return cells;
}

export function daysBetweenDateKeys(startDate: string, endDate: string): number {
  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);
  if (!start || !end) return 0;
  const startMs = Date.UTC(start.year, start.month - 1, start.day);
  const endMs = Date.UTC(end.year, end.month - 1, end.day);
  return Math.round((endMs - startMs) / 86400000);
}

function clampRecentDays(days: number): number {
  if (!Number.isFinite(days)) return RECENT_DAYS;
  return Math.min(MAX_RECENT_DAYS, Math.max(MIN_RECENT_DAYS, Math.trunc(days)));
}

export function parseRecentDays(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  const days = Number(trimmed);
  return days >= MIN_RECENT_DAYS && days <= MAX_RECENT_DAYS ? days : null;
}

export function isValidCustomRange(startDate: string, endDate: string, today: string): boolean {
  return (
    isValidDateKey(startDate) &&
    isValidDateKey(endDate) &&
    startDate >= MIN_CUSTOM_DATE &&
    startDate <= endDate &&
    endDate <= today
  );
}

export function findEarliestRecordDate(
  records: RecordsMap,
  today: string,
): string | undefined {
  let earliest: string | undefined;
  for (const [dateKey, record] of Object.entries(records)) {
    if (!record || Object.keys(record).length === 0) continue;
    if (!isValidDateKey(dateKey) || dateKey < MIN_CUSTOM_DATE || dateKey > today) continue;
    if (earliest === undefined || dateKey < earliest) earliest = dateKey;
  }
  return earliest;
}

// 把日期范围解析为日期键，始终按从新到旧排列；全部范围从今天覆盖到给定最早日期，无最早日期时仅返回今天
export function resolveDateRangeKeys(
  selection: DateRangeSelection,
  today: string,
  earliestAllDate?: string,
): string[] {
  if (selection.mode === 'recent') {
    return buildRecentDateKeys(today, clampRecentDays(selection.days));
  }
  if (selection.mode === 'all') {
    if (
      earliestAllDate === undefined ||
      !isValidDateKey(earliestAllDate) ||
      earliestAllDate < MIN_CUSTOM_DATE ||
      earliestAllDate > today
    ) {
      return [today];
    }
    return buildRecentDateKeys(today, daysBetweenDateKeys(earliestAllDate, today) + 1);
  }
  const endDate = selection.endDate > today ? today : selection.endDate;
  if (!isValidDateKey(selection.startDate) || !isValidDateKey(endDate)) return [today];
  if (selection.startDate < MIN_CUSTOM_DATE || selection.startDate > endDate) return [today];
  return buildRecentDateKeys(endDate, daysBetweenDateKeys(selection.startDate, endDate) + 1);
}

// 主页日期范围解析为表格行日期键，全部范围从今天覆盖到最早一条记录
export function resolveHomeDateKeys(
  selection: DateRangeSelection,
  today: string,
  records: RecordsMap,
): string[] {
  return resolveDateRangeKeys(selection, today, findEarliestRecordDate(records, today));
}

export function formatRangeSummary(selection: DateRangeSelection): string {
  if (selection.mode === 'recent') return `近${selection.days}天`;
  if (selection.mode === 'all') return '全部记录';
  if (selection.startDate === selection.endDate) return selection.endDate.slice(5);
  if (selection.startDate.slice(0, 4) === selection.endDate.slice(0, 4)) {
    return `${selection.startDate.slice(5)} 至 ${selection.endDate.slice(5)}`;
  }
  return `${selection.startDate} 至 ${selection.endDate}`;
}

export function createDateRangeDraft(
  selection: DateRangeSelection,
  today: string,
  earliestAllDate?: string,
): DateRangeDraft {
  const days = selection.mode === 'recent' ? clampRecentDays(selection.days) : clampRecentDays(RECENT_DAYS);
  let startDate: string;
  let endDate: string;
  if (selection.mode === 'custom') {
    startDate = selection.startDate;
    endDate = selection.endDate;
  } else {
    endDate = today;
    if (selection.mode === 'all') {
      startDate = earliestAllDate ?? shiftDateKey(today, -(days - 1));
    } else {
      startDate = shiftDateKey(today, -(days - 1));
    }
  }
  if (startDate < MIN_CUSTOM_DATE) startDate = MIN_CUSTOM_DATE;
  return { mode: selection.mode, daysText: String(days), startDate, endDate };
}

// 校验来自本地存储或外部的范围值，非法时返回 null 以回退默认范围
export function parseDateRangeSelection(
  value: unknown,
  today: string,
): DateRangeSelection | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (candidate.mode === 'recent') {
    const days = candidate.days;
    if (
      typeof days === 'number' &&
      Number.isInteger(days) &&
      days >= MIN_RECENT_DAYS &&
      days <= MAX_RECENT_DAYS
    ) {
      return { mode: 'recent', days };
    }
    return null;
  }
  if (candidate.mode === 'all') return { mode: 'all' };
  if (candidate.mode === 'custom') {
    const startDate = candidate.startDate;
    const endDate = candidate.endDate;
    if (typeof startDate !== 'string' || typeof endDate !== 'string') return null;
    if (!isValidCustomRange(startDate, endDate, today)) return null;
    return { mode: 'custom', startDate, endDate };
  }
  return null;
}
