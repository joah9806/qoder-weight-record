// 打卡记录领域模块：日期范围生成、记录类型与纯函数更新逻辑；不负责持久化，也不涉及界面。

export const CHECK_FIELDS = ['breakfast', 'lunch', 'dinner', 'cardio', 'strength'] as const;
export type CheckField = (typeof CHECK_FIELDS)[number];

export const CHECK_FIELD_LABELS: Record<CheckField, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  cardio: '有氧',
  strength: '力量',
};

// 单日记录，weight 单位为斤
export type DailyRecord = {
  weight?: number;
} & Partial<Record<CheckField, boolean>>;

// 以 YYYY-MM-DD 日期为键的记录集合
export type RecordsMap = Record<string, DailyRecord>;

export type SimpleDate = { year: number; month: number; day: number };

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toDateKey({ year, month, day }: SimpleDate): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function todayKey(now: Date = new Date()): string {
  return toDateKey({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
}

// 返回以 endDateKey 为终点、向前共 days 天的日期键，按从新到旧排列（endDateKey 在最前）
export function buildRecentDateKeys(endDateKey: string, days: number): string[] {
  const [year, month, day] = endDateKey.split('-').map(Number);
  const cursor = new Date(year, month - 1, day);
  const keys: string[] = [];
  for (let i = 0; i < days; i += 1) {
    keys.push(
      toDateKey({ year: cursor.getFullYear(), month: cursor.getMonth() + 1, day: cursor.getDate() }),
    );
    cursor.setDate(cursor.getDate() - 1);
  }
  return keys;
}

export function formatShortDate(dateKey: string): string {
  return dateKey.slice(5);
}

// 校验并清洗来自存储或备份的记录：只保留合法日期的有效体重（一位小数）与已勾选项目，忽略非法条目
export function parseRecordsMap(value: unknown): RecordsMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const records: RecordsMap = {};
  for (const [dateKey, raw] of Object.entries(value)) {
    if (!isValidDateKeyText(dateKey)) continue;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) continue;
    const item = raw as Record<string, unknown>;
    const record: DailyRecord = {};
    const weight = item.weight;
    if (typeof weight === 'number' && Number.isFinite(weight) && weight >= 0.1 && weight <= 999.9) {
      record.weight = Math.round(weight * 10) / 10;
    }
    for (const field of CHECK_FIELDS) {
      if (item[field] === true) record[field] = true;
    }
    if (Object.keys(record).length > 0) records[dateKey] = record;
  }
  return records;
}

function isValidDateKeyText(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function toggleCheck(records: RecordsMap, dateKey: string, field: CheckField): RecordsMap {
  const current = records[dateKey] ?? {};
  return { ...records, [dateKey]: { ...current, [field]: !current[field] } };
}

export function setWeight(records: RecordsMap, dateKey: string, weight: number | null): RecordsMap {
  const next: DailyRecord = { ...(records[dateKey] ?? {}) };
  if (weight === null) {
    delete next.weight;
  } else {
    next.weight = weight;
  }
  const remaining: RecordsMap = { ...records };
  if (Object.keys(next).length === 0) {
    delete remaining[dateKey];
  } else {
    remaining[dateKey] = next;
  }
  return remaining;
}

// 接受 0.1 - 999.9，最多一位小数；格式不合法返回 null
export function parseWeightInput(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d{1,3}(\.\d)?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0.1 || value > 999.9) return null;
  return value;
}

// 体重统一显示一位小数，与表格、BMI、趋势和弹窗保持一致
export function formatWeight(weight: number): string {
  return (Math.round(weight * 10) / 10).toFixed(1);
}
