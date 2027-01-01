// 饮食领域模块：定义 16+8 进食窗口、餐次时间、窗口内外判定、按日期范围汇总的饮食概览、本地存储解析与主页三餐单向同步所需的纯函数；不涉及界面与存储读写。
import {
  MIN_CUSTOM_DATE,
  isValidDateKey,
  parseDateKey,
  resolveDateRangeKeys,
  shiftDateKey,
  type DateRangeSelection,
} from './dateRange';
import type { RecordsMap } from './records';

export const DIET_MEALS = ['breakfast', 'lunch', 'dinner'] as const;
export type DietMeal = (typeof DIET_MEALS)[number];

export const DIET_MEAL_LABELS: Record<DietMeal, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
};

export const WINDOW_DURATION_MINUTES = 8 * 60;
export const WINDOW_STEP_MINUTES = 30;
export const MEAL_STEP_MINUTES = 15;
export const DEFAULT_WINDOW_START = '10:00';
export const DIET_WEEK_DAYS = 7;
export const DEFAULT_DIET_RANGE: DateRangeSelection = { mode: 'recent', days: DIET_WEEK_DAYS };

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'] as const;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export type DietDayRecord = {
  windowStart: string;
  meals: Partial<Record<DietMeal, string>>;
};

export type DietMap = Record<string, DietDayRecord>;

export type DietData = {
  days: DietMap;
  defaultWindowStart: string;
};

export const EMPTY_DIET_DATA: DietData = {
  days: {},
  defaultWindowStart: DEFAULT_WINDOW_START,
};

export type MealWindowStatus = 'in' | 'out';
export type DietDayStatus = 'complete' | 'warning' | 'none';

export type DietDaySummary = {
  recorded: number;
  inWindow: number;
  allInWindow: boolean;
  status: DietDayStatus;
};

export type DietOverviewDay = {
  dateKey: string;
  monthNumber: number;
  dayNumber: number;
  weekdayLabel: string;
  status: DietDayStatus;
  isToday: boolean;
};

export type DietOverview = {
  days: DietOverviewDay[];
  completeDays: number;
  totalDays: number;
};

export type WindowEnd = {
  endTime: string;
  endsNextDay: boolean;
};

export type WindowSegment = {
  start: number;
  duration: number;
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidWindowStartMinutes(minutes: number): boolean {
  return minutes % WINDOW_STEP_MINUTES === 0;
}

export function parseTimeText(value: string): number | null {
  if (typeof value !== 'string' || !TIME_PATTERN.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function formatTimeMinutes(minutes: number): string {
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(normalized / 60))}:${pad2(normalized % 60)}`;
}

export function normalizeTimeText(value: string): string | null {
  const minutes = parseTimeText(value);
  return minutes === null ? null : formatTimeMinutes(minutes);
}

// 窗口开始时间只允许落在 30 分钟刻度上
export function normalizeWindowStartText(value: string): string | null {
  const minutes = parseTimeText(value);
  if (minutes === null || !isValidWindowStartMinutes(minutes)) return null;
  return formatTimeMinutes(minutes);
}

export function shiftTimeText(timeText: string, deltaMinutes: number): string | null {
  const minutes = parseTimeText(timeText);
  if (minutes === null) return null;
  return formatTimeMinutes(minutes + deltaMinutes);
}

export function shiftWindowStart(startText: string, deltaSteps: number): string {
  const minutes =
    parseTimeText(startText) ?? (parseTimeText(DEFAULT_WINDOW_START) as number);
  const base = isValidWindowStartMinutes(minutes)
    ? minutes
    : (parseTimeText(DEFAULT_WINDOW_START) as number);
  return formatTimeMinutes(base + deltaSteps * WINDOW_STEP_MINUTES);
}

export function getWindowEnd(startText: string): WindowEnd {
  const start = normalizeWindowStartText(startText) ?? DEFAULT_WINDOW_START;
  const startMinutes = parseTimeText(start) as number;
  const total = startMinutes + WINDOW_DURATION_MINUTES;
  return {
    endTime: formatTimeMinutes(total),
    endsNextDay: total >= 1440,
  };
}

// 时间轴上的进食窗口分段（分钟坐标 0-1440），跨午夜时拆成前后两段
export function getWindowSegments(startText: string): WindowSegment[] {
  const start = normalizeWindowStartText(startText) ?? DEFAULT_WINDOW_START;
  const startMinutes = parseTimeText(start) as number;
  const total = startMinutes + WINDOW_DURATION_MINUTES;
  if (total <= 1440) return [{ start: startMinutes, duration: WINDOW_DURATION_MINUTES }];
  return [
    { start: startMinutes, duration: 1440 - startMinutes },
    { start: 0, duration: total - 1440 },
  ];
}

export function compareMealWithWindow(
  timeText: string | null | undefined,
  windowStart: string,
): MealWindowStatus | null {
  if (!timeText) return null;
  const mealMinutes = parseTimeText(timeText);
  const normalizedStart = normalizeWindowStartText(windowStart);
  const windowStartMinutes = normalizedStart ? parseTimeText(normalizedStart) : null;
  if (mealMinutes === null || windowStartMinutes === null) return null;
  const offset = (mealMinutes - windowStartMinutes + 1440) % 1440;
  return offset <= WINDOW_DURATION_MINUTES ? 'in' : 'out';
}

export function formatWindowRangeLabel(startText: string): string {
  const start = normalizeWindowStartText(startText) ?? DEFAULT_WINDOW_START;
  const { endTime, endsNextDay } = getWindowEnd(start);
  return endsNextDay ? `${start} – 次日 ${endTime}` : `${start} – ${endTime}`;
}

export function getCurrentTimeText(now: Date = new Date()): string {
  return formatTimeMinutes(now.getHours() * 60 + now.getMinutes());
}

export function getPrevDietDateKey(dateKey: string): string {
  return shiftDateKey(dateKey, -1);
}

export function getNextDietDateKey(dateKey: string, today: string): string | null {
  const next = shiftDateKey(dateKey, 1);
  return next <= today ? next : null;
}

export function formatDietDateLabel(dateKey: string): string {
  const parts = parseDateKey(dateKey);
  if (!parts) return dateKey;
  const weekday = WEEKDAY_LABELS[new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()];
  return `${parts.month}月${parts.day}日 周${weekday}`;
}

export function formatWeekdayLabel(dateKey: string): string {
  const parts = parseDateKey(dateKey);
  if (!parts) return '';
  return WEEKDAY_LABELS[new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()];
}

export function getDayWindowStart(data: DietData, dateKey: string): string {
  return data.days[dateKey]?.windowStart ?? data.defaultWindowStart;
}

export function summarizeDietDay(
  day: DietDayRecord | undefined,
  windowStart: string,
): DietDaySummary {
  let recorded = 0;
  let inWindow = 0;
  for (const meal of DIET_MEALS) {
    const timeText = day?.meals[meal];
    if (!timeText) continue;
    recorded += 1;
    if (compareMealWithWindow(timeText, windowStart) === 'in') inWindow += 1;
  }
  const allInWindow = recorded === DIET_MEALS.length && inWindow === recorded;
  const status: DietDayStatus = recorded === 0 ? 'none' : allInWindow ? 'complete' : 'warning';
  return { recorded, inWindow, allInWindow, status };
}

export function getDaySummary(data: DietData, dateKey: string): DietDaySummary {
  return summarizeDietDay(data.days[dateKey], getDayWindowStart(data, dateKey));
}

export function formatMealSummary(summary: DietDaySummary): string {
  if (summary.recorded === 0) return '尚未记录';
  return `${summary.inWindow} / ${summary.recorded} 在窗口内`;
}

// 最早有餐次记录的饮食日期，忽略无餐次的窗口记录、非法日期与未来日期
export function findEarliestDietDate(data: DietData, today: string): string | undefined {
  let earliest: string | undefined;
  for (const [dateKey, day] of Object.entries(data.days)) {
    if (!isValidDateKey(dateKey) || dateKey < MIN_CUSTOM_DATE || dateKey > today) continue;
    if (!day || !DIET_MEALS.some((meal) => Boolean(day.meals[meal]))) continue;
    if (earliest === undefined || dateKey < earliest) earliest = dateKey;
  }
  return earliest;
}

// 按日期范围生成饮食概览，日期从旧到新排列，点击日期可跳转查看对应饮食记录
export function getDietOverview(
  data: DietData,
  selection: DateRangeSelection,
  today: string,
): DietOverview {
  const dateKeys = resolveDateRangeKeys(selection, today, findEarliestDietDate(data, today)).reverse();
  const days = dateKeys.map((dateKey) => {
    const summary = getDaySummary(data, dateKey);
    return {
      dateKey,
      monthNumber: Number(dateKey.slice(5, 7)),
      dayNumber: Number(dateKey.slice(8)),
      weekdayLabel: formatWeekdayLabel(dateKey),
      status: summary.status,
      isToday: dateKey === today,
    };
  });
  return {
    days,
    completeDays: days.filter((day) => day.status === 'complete').length,
    totalDays: days.length,
  };
}

// 修改某天窗口开始时间，同时记为后续新日期的默认窗口；已有餐次的日期保留当天自定义窗口
export function setDietWindowStart(
  data: DietData,
  dateKey: string,
  startText: string,
): DietData {
  if (!isValidDateKey(dateKey)) return data;
  const normalized = normalizeWindowStartText(startText);
  if (!normalized) return data;
  const current = data.days[dateKey];
  const currentStart = current?.windowStart ?? data.defaultWindowStart;
  if (normalized === currentStart && normalized === data.defaultWindowStart) return data;

  const days = { ...data.days };
  const meals = current?.meals ?? {};
  const hasMeals = DIET_MEALS.some((meal) => Boolean(meals[meal]));
  if (hasMeals) {
    days[dateKey] = { windowStart: normalized, meals: { ...meals } };
  } else {
    delete days[dateKey];
  }
  return { days, defaultWindowStart: normalized };
}

// 写入或清除某餐时间；清除后若当天没有餐次且窗口沿用默认值，则移除该天空记录
export function setDietMealTime(
  data: DietData,
  dateKey: string,
  meal: DietMeal,
  timeText: string | null,
): DietData {
  if (!isValidDateKey(dateKey)) return data;
  const current = data.days[dateKey];
  const windowStart = current?.windowStart ?? data.defaultWindowStart;
  const meals = { ...(current?.meals ?? {}) };

  if (timeText === null) {
    if (!meals[meal]) return data;
    delete meals[meal];
  } else {
    const normalized = normalizeTimeText(timeText);
    if (!normalized) return data;
    if (meals[meal] === normalized) return data;
    meals[meal] = normalized;
  }

  const days = { ...data.days };
  const hasMeals = DIET_MEALS.some((item) => Boolean(meals[item]));
  if (!hasMeals && windowStart === data.defaultWindowStart) {
    delete days[dateKey];
  } else {
    days[dateKey] = { windowStart, meals };
  }
  return { ...data, days };
}

// 饮食记录保存时的主页单向同步：只勾选对应餐次，不清除主页已有的其他打卡
export function markHomeMealEaten(
  records: RecordsMap,
  dateKey: string,
  meal: DietMeal,
): RecordsMap {
  if (!isValidDateKey(dateKey)) return records;
  const record = records[dateKey];
  if (record?.[meal] === true) return records;
  return {
    ...records,
    [dateKey]: { ...(record ?? {}), [meal]: true },
  };
}

// 校验来自本地存储的饮食数据，丢弃非法日期、窗口与餐次时间并回退默认值
export function parseDietData(value: unknown): DietData {
  if (!isPlainObject(value)) return EMPTY_DIET_DATA;

  const rawDefault = value.defaultWindowStart;
  const defaultWindowStart =
    (typeof rawDefault === 'string' ? normalizeWindowStartText(rawDefault) : null) ??
    DEFAULT_WINDOW_START;

  const days: DietMap = {};
  if (isPlainObject(value.days)) {
    for (const [dateKey, rawDay] of Object.entries(value.days)) {
      if (!isValidDateKey(dateKey) || !isPlainObject(rawDay)) continue;
      const rawWindowStart = rawDay.windowStart;
      const windowStart =
        typeof rawWindowStart === 'string' ? normalizeWindowStartText(rawWindowStart) : null;
      if (!windowStart) continue;

      const rawMeals = isPlainObject(rawDay.meals) ? rawDay.meals : {};
      const meals: Partial<Record<DietMeal, string>> = {};
      for (const meal of DIET_MEALS) {
        const rawTime = rawMeals[meal];
        if (typeof rawTime !== 'string') continue;
        const normalized = normalizeTimeText(rawTime);
        if (normalized) meals[meal] = normalized;
      }
      days[dateKey] = { windowStart, meals };
    }
  }

  return { days, defaultWindowStart };
}
