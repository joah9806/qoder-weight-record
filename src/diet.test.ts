// 饮食领域逻辑单元测试：覆盖 16+8 窗口时间计算、跨午夜判定、三餐状态、按日期范围的饮食概览、读写与持久化解析、主页三餐单向同步。
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DIET_RANGE,
  DIET_MEALS,
  EMPTY_DIET_DATA,
  compareMealWithWindow,
  findEarliestDietDate,
  formatDietDateLabel,
  formatMealSummary,
  formatWindowRangeLabel,
  getCurrentTimeText,
  getDaySummary,
  getDayWindowStart,
  getDietOverview,
  getNextDietDateKey,
  getPrevDietDateKey,
  getWindowEnd,
  getWindowSegments,
  markHomeMealEaten,
  normalizeTimeText,
  normalizeWindowStartText,
  parseDietData,
  parseTimeText,
  setDietMealTime,
  setDietWindowStart,
  shiftTimeText,
  shiftWindowStart,
  summarizeDietDay,
  type DietData,
  type DietDayRecord,
} from './diet';

function day(
  windowStart: string,
  meals: Partial<Record<(typeof DIET_MEALS)[number], string>>,
): DietDayRecord {
  return { windowStart, meals };
}

const COMPLETE_DAY = day('10:00', { breakfast: '10:15', lunch: '12:40', dinner: '17:35' });
const MIXED_DAY = day('10:00', { breakfast: '09:40', lunch: '12:25' });

describe('时间解析与窗口计算', () => {
  it('严格解析 HH:mm 时间并格式化回两位数字', () => {
    expect(parseTimeText('00:00')).toBe(0);
    expect(parseTimeText('10:30')).toBe(630);
    expect(parseTimeText('23:59')).toBe(1439);
    expect(parseTimeText('24:00')).toBeNull();
    expect(parseTimeText('9:40')).toBeNull();
    expect(parseTimeText('10:60')).toBeNull();
    expect(parseTimeText('')).toBeNull();
  });

  it('窗口开始时间只接受 30 分钟刻度', () => {
    expect(normalizeWindowStartText('09:30')).toBe('09:30');
    expect(normalizeWindowStartText('10:00')).toBe('10:00');
    expect(normalizeWindowStartText('10:15')).toBeNull();
    expect(normalizeWindowStartText('25:00')).toBeNull();
    expect(normalizeTimeText('09:40')).toBe('09:40');
    expect(normalizeTimeText('9:40')).toBeNull();
  });

  it('按 30 分钟步进调整窗口开始时间并支持跨午夜循环', () => {
    expect(shiftWindowStart('10:00', 1)).toBe('10:30');
    expect(shiftWindowStart('10:00', -1)).toBe('09:30');
    expect(shiftWindowStart('23:30', 1)).toBe('00:00');
    expect(shiftWindowStart('00:00', -1)).toBe('23:30');
    expect(shiftWindowStart('invalid', 1)).toBe('10:30');
  });

  it('结束时间为开始时间加 8 小时，16:00 及以后跨到次日', () => {
    expect(getWindowEnd('10:00')).toEqual({ endTime: '18:00', endsNextDay: false });
    expect(getWindowEnd('15:30')).toEqual({ endTime: '23:30', endsNextDay: false });
    expect(getWindowEnd('16:00')).toEqual({ endTime: '00:00', endsNextDay: true });
    expect(getWindowEnd('20:00')).toEqual({ endTime: '04:00', endsNextDay: true });
    expect(formatWindowRangeLabel('10:00')).toBe('10:00 – 18:00');
    expect(formatWindowRangeLabel('20:00')).toBe('20:00 – 次日 04:00');
  });

  it('时间轴分段在跨午夜时拆成两段，其余情况为单段', () => {
    expect(getWindowSegments('10:00')).toEqual([{ start: 600, duration: 480 }]);
    expect(getWindowSegments('16:00')).toEqual([{ start: 960, duration: 480 }]);
    expect(getWindowSegments('20:00')).toEqual([
      { start: 1200, duration: 240 },
      { start: 0, duration: 240 },
    ]);
  });

  it('餐次时间按 15 分钟步进并支持跨日循环', () => {
    expect(shiftTimeText('18:40', 15)).toBe('18:55');
    expect(shiftTimeText('09:40', -15)).toBe('09:25');
    expect(shiftTimeText('23:50', 15)).toBe('00:05');
    expect(shiftTimeText('00:05', -15)).toBe('23:50');
    expect(shiftTimeText('bad', 15)).toBeNull();
  });

  it('当前时间按本地时间格式化为 HH:mm', () => {
    expect(getCurrentTimeText(new Date(2026, 11, 30, 9, 40))).toBe('09:40');
    expect(getCurrentTimeText(new Date(2026, 11, 30, 0, 5))).toBe('00:05');
  });
});

describe('三餐窗口内外判定', () => {
  it('普通窗口包含起止边界，超出即视为窗口外', () => {
    expect(compareMealWithWindow('10:00', '10:00')).toBe('in');
    expect(compareMealWithWindow('18:00', '10:00')).toBe('in');
    expect(compareMealWithWindow('18:01', '10:00')).toBe('out');
    expect(compareMealWithWindow('09:59', '10:00')).toBe('out');
    expect(compareMealWithWindow(undefined, '10:00')).toBeNull();
  });

  it('跨午夜窗口按循环时间判断', () => {
    expect(compareMealWithWindow('20:00', '20:00')).toBe('in');
    expect(compareMealWithWindow('23:59', '20:00')).toBe('in');
    expect(compareMealWithWindow('00:00', '20:00')).toBe('in');
    expect(compareMealWithWindow('04:00', '20:00')).toBe('in');
    expect(compareMealWithWindow('04:01', '20:00')).toBe('out');
    expect(compareMealWithWindow('19:59', '20:00')).toBe('out');
    expect(compareMealWithWindow('12:00', '20:00')).toBe('out');
    expect(compareMealWithWindow('00:00', '16:00')).toBe('in');
    expect(compareMealWithWindow('00:01', '16:00')).toBe('out');
  });

  it('非法时间或窗口返回 null', () => {
    expect(compareMealWithWindow('25:00', '10:00')).toBeNull();
    expect(compareMealWithWindow('12:00', '10:15')).toBeNull();
  });
});

describe('每日汇总与饮食概览', () => {
  it('未记录、部分记录与全部在窗口内的状态', () => {
    const empty = summarizeDietDay(undefined, '10:00');
    expect(empty).toEqual({ recorded: 0, inWindow: 0, allInWindow: false, status: 'none' });
    expect(formatMealSummary(empty)).toBe('尚未记录');

    const mixed = summarizeDietDay(MIXED_DAY, '10:00');
    expect(mixed).toEqual({ recorded: 2, inWindow: 1, allInWindow: false, status: 'warning' });
    expect(formatMealSummary(mixed)).toBe('1 / 2 在窗口内');

    const complete = summarizeDietDay(COMPLETE_DAY, '10:00');
    expect(complete).toEqual({ recorded: 3, inWindow: 3, allInWindow: true, status: 'complete' });
    expect(formatMealSummary(complete)).toBe('3 / 3 在窗口内');
  });

  it('三餐齐全但有一餐在窗口外时不算达标', () => {
    const summary = summarizeDietDay(
      day('10:00', { breakfast: '10:15', lunch: '12:40', dinner: '18:01' }),
      '10:00',
    );
    expect(summary).toEqual({ recorded: 3, inWindow: 2, allInWindow: false, status: 'warning' });
    expect(formatMealSummary(summary)).toBe('2 / 3 在窗口内');
  });

  it('日期标签与星期计算正确', () => {
    expect(formatDietDateLabel('2026-12-30')).toBe('12月30日 周三');
    expect(formatDietDateLabel('2027-01-01')).toBe('1月1日 周五');
    expect(formatDietDateLabel('bad')).toBe('bad');
  });

  it('前后日期切换支持跨年，今天之后不可继续前进', () => {
    expect(getPrevDietDateKey('2027-01-01')).toBe('2026-12-31');
    expect(getNextDietDateKey('2026-12-29', '2026-12-30')).toBe('2026-12-30');
    expect(getNextDietDateKey('2026-12-30', '2026-12-30')).toBeNull();
  });

  it('默认饮食概览为近 7 天，按从旧到新排列并统计达标天数', () => {
    const data: DietData = {
      defaultWindowStart: '10:00',
      days: {
        '2026-12-24': COMPLETE_DAY,
        '2026-12-25': COMPLETE_DAY,
        '2026-12-27': MIXED_DAY,
        '2026-12-28': COMPLETE_DAY,
        '2026-12-29': COMPLETE_DAY,
        '2026-12-30': MIXED_DAY,
      },
    };
    expect(DEFAULT_DIET_RANGE).toEqual({ mode: 'recent', days: 7 });
    const overview = getDietOverview(data, DEFAULT_DIET_RANGE, '2026-12-30');
    expect(overview.totalDays).toBe(7);
    expect(overview.days.map((item) => item.dateKey)).toEqual([
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
    ]);
    expect(overview.days.map((item) => item.monthNumber)).toEqual([12, 12, 12, 12, 12, 12, 12]);
    expect(overview.days.map((item) => item.dayNumber)).toEqual([24, 25, 26, 27, 28, 29, 30]);
    expect(overview.days.map((item) => item.weekdayLabel)).toEqual([
      '四',
      '五',
      '六',
      '日',
      '一',
      '二',
      '三',
    ]);
    expect(overview.days.map((item) => item.status)).toEqual([
      'complete',
      'complete',
      'none',
      'warning',
      'complete',
      'complete',
      'warning',
    ]);
    expect(overview.days.filter((item) => item.isToday).map((item) => item.dateKey)).toEqual([
      '2026-12-30',
    ]);
    expect(overview.completeDays).toBe(4);
  });

  it('饮食概览支持近 30 天、自定义起止日期与全部记录', () => {
    const data: DietData = {
      defaultWindowStart: '10:00',
      days: {
        '2026-11-01': { windowStart: '10:00', meals: {} },
        '2026-11-20': COMPLETE_DAY,
        '2026-12-24': COMPLETE_DAY,
        '2026-12-27': MIXED_DAY,
        '2026-12-28': COMPLETE_DAY,
        '2027-01-02': COMPLETE_DAY,
      },
    };
    expect(findEarliestDietDate(data, '2026-12-30')).toBe('2026-11-20');

    const month = getDietOverview(data, { mode: 'recent', days: 30 }, '2026-12-30');
    expect(month.totalDays).toBe(30);
    expect(month.days[0].dateKey).toBe('2026-12-01');
    expect(month.days[month.days.length - 1].dateKey).toBe('2026-12-30');
    expect(month.completeDays).toBe(2);

    const custom = getDietOverview(
      data,
      { mode: 'custom', startDate: '2026-11-19', endDate: '2026-11-21' },
      '2026-12-30',
    );
    expect(custom.days.map((item) => item.dateKey)).toEqual([
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
    ]);
    expect(custom.days.map((item) => item.status)).toEqual(['none', 'complete', 'none']);
    expect(custom.completeDays).toBe(1);

    const all = getDietOverview(data, { mode: 'all' }, '2026-12-30');
    expect(all.totalDays).toBe(41);
    expect(all.days[0].dateKey).toBe('2026-11-20');
    expect(all.days[all.days.length - 1].dateKey).toBe('2026-12-30');
    expect(all.days[0].monthNumber).toBe(11);
    expect(all.days[all.days.length - 1].monthNumber).toBe(12);
    expect(all.completeDays).toBe(3);
  });

  it('无餐次记录、非法日期与未来日期不参与最早日期，无记录时全部范围仅含今天', () => {
    const data: DietData = {
      defaultWindowStart: '10:00',
      days: {
        '2026-12-01': { windowStart: '10:00', meals: {} },
        'bad-date': COMPLETE_DAY,
        '2027-01-02': COMPLETE_DAY,
      },
    };
    expect(findEarliestDietDate(data, '2026-12-30')).toBeUndefined();
    expect(findEarliestDietDate(EMPTY_DIET_DATA, '2026-12-30')).toBeUndefined();
    const all = getDietOverview(data, { mode: 'all' }, '2026-12-30');
    expect(all.totalDays).toBe(1);
    expect(all.completeDays).toBe(0);
    expect(all.days[0]).toMatchObject({
      dateKey: '2026-12-30',
      monthNumber: 12,
      dayNumber: 30,
      status: 'none',
      isToday: true,
    });
  });

  it('历史日期的自定义窗口独立保留并用于当天判断', () => {
    const data: DietData = {
      defaultWindowStart: '10:00',
      days: {
        '2026-12-29': day('08:00', { breakfast: '08:30', lunch: '12:00', dinner: '15:30' }),
        '2026-12-30': day('10:00', { breakfast: '10:15', lunch: '12:40', dinner: '17:35' }),
      },
    };
    expect(getDaySummary(data, '2026-12-29').status).toBe('complete');
    expect(getDaySummary(data, '2026-12-30').status).toBe('complete');
    expect(getDayWindowStart(data, '2026-12-31')).toBe('10:00');
  });
});

describe('饮食数据读写与默认窗口', () => {
  it('修改窗口会记住默认开始时间，新日期默认继承该窗口', () => {
    const first = setDietWindowStart(EMPTY_DIET_DATA, '2026-12-30', '09:30');
    expect(first.defaultWindowStart).toBe('09:30');
    expect(first.days).toEqual({});
    expect(getDayWindowStart(first, '2026-12-30')).toBe('09:30');
    expect(getDayWindowStart(first, '2026-12-31')).toBe('09:30');

    const withYesterdayMeal = setDietMealTime(first, '2026-12-29', 'lunch', '12:00');
    expect(withYesterdayMeal.days['2026-12-29']).toEqual({
      windowStart: '09:30',
      meals: { lunch: '12:00' },
    });

    const second = setDietWindowStart(withYesterdayMeal, '2026-12-30', '10:30');
    expect(second.defaultWindowStart).toBe('10:30');
    expect(second.days['2026-12-30']).toBeUndefined();
    expect(second.days['2026-12-29']).toEqual({
      windowStart: '09:30',
      meals: { lunch: '12:00' },
    });
    expect(getDayWindowStart(second, '2026-12-31')).toBe('10:30');
  });

  it('写入、覆盖、清除餐次时间且不修改原数据', () => {
    const base: DietData = {
      defaultWindowStart: '10:00',
      days: { '2026-12-30': { windowStart: '10:00', meals: { breakfast: '10:15' } } },
    };
    const lunch = setDietMealTime(base, '2026-12-30', 'lunch', '12:40');
    expect(lunch.days['2026-12-30'].meals).toEqual({ breakfast: '10:15', lunch: '12:40' });
    expect(base.days['2026-12-30'].meals).toEqual({ breakfast: '10:15' });

    const updated = setDietMealTime(lunch, '2026-12-30', 'breakfast', '10:30');
    expect(updated.days['2026-12-30'].meals.breakfast).toBe('10:30');

    const cleared = setDietMealTime(updated, '2026-12-30', 'breakfast', null);
    expect(cleared.days['2026-12-30'].meals).toEqual({ lunch: '12:40' });
    expect(setDietMealTime(cleared, '2026-12-30', 'breakfast', null)).toBe(cleared);
  });

  it('清除当天最后一餐时：沿用默认窗口则移除空记录，自定义窗口则保留', () => {
    let data = setDietMealTime(EMPTY_DIET_DATA, '2026-12-30', 'breakfast', '10:15');
    expect(data.days['2026-12-30']).toEqual({
      windowStart: '10:00',
      meals: { breakfast: '10:15' },
    });
    data = setDietMealTime(data, '2026-12-30', 'breakfast', null);
    expect(data.days['2026-12-30']).toBeUndefined();

    let custom = setDietWindowStart(EMPTY_DIET_DATA, '2026-12-30', '09:30');
    custom = setDietMealTime(custom, '2026-12-30', 'breakfast', '09:40');
    custom = setDietWindowStart(custom, '2026-12-30', '10:00');
    custom = setDietWindowStart(custom, '2026-12-29', '08:00');
    expect(getDayWindowStart(custom, '2026-12-30')).toBe('10:00');
    const cleared = setDietMealTime(custom, '2026-12-30', 'breakfast', null);
    expect(cleared.days['2026-12-30']).toEqual({ windowStart: '10:00', meals: {} });
    expect(getDaySummary(cleared, '2026-12-30').status).toBe('none');
  });

  it('修改已有餐次的日期窗口会保留餐次并更新当天窗口', () => {
    const data: DietData = {
      defaultWindowStart: '10:00',
      days: { '2026-12-30': { windowStart: '10:00', meals: { breakfast: '10:15' } } },
    };
    const moved = setDietWindowStart(data, '2026-12-30', '09:30');
    expect(moved.days['2026-12-30']).toEqual({
      windowStart: '09:30',
      meals: { breakfast: '10:15' },
    });
    expect(moved.defaultWindowStart).toBe('09:30');
  });

  it('拒绝非法日期、非法窗口与非法餐次时间', () => {
    const base = setDietMealTime(EMPTY_DIET_DATA, '2026-12-30', 'lunch', '12:40');
    expect(setDietWindowStart(base, '2026-12-30', '10:15')).toBe(base);
    expect(setDietWindowStart(base, 'bad-date', '09:30')).toBe(base);
    expect(setDietMealTime(base, '2026-12-30', 'dinner', '25:00')).toBe(base);
    expect(setDietMealTime(base, 'bad-date', 'dinner', '18:00')).toBe(base);
    expect(setDietMealTime(base, '2026-12-30', 'lunch', '12:40')).toBe(base);
  });
});

describe('主页三餐单向同步', () => {
  it('保存饮食餐次时勾选主页对应餐次并保留其他打卡', () => {
    const records = {
      '2026-12-30': { weight: 150, cardio: true, lunch: false },
    };
    const synced = markHomeMealEaten(records, '2026-12-30', 'lunch');
    expect(synced['2026-12-30']).toEqual({
      weight: 150,
      cardio: true,
      lunch: true,
    });
    expect(records['2026-12-30'].lunch).toBe(false);
    expect(markHomeMealEaten(synced, '2026-12-30', 'lunch')).toBe(synced);
  });

  it('已有餐次为 true 时保持原引用，新日期只新增对应餐次', () => {
    const records = { '2026-12-30': { breakfast: true } };
    expect(markHomeMealEaten(records, '2026-12-30', 'breakfast')).toBe(records);
    const next = markHomeMealEaten(records, '2026-12-29', 'dinner');
    expect(next['2026-12-29']).toEqual({ dinner: true });
    expect(next['2026-12-30']).toEqual({ breakfast: true });
    expect(markHomeMealEaten(records, 'bad-date', 'breakfast')).toBe(records);
  });

  it('清除饮食记录不会取消主页已有打卡', () => {
    const dated = setDietMealTime(EMPTY_DIET_DATA, '2026-12-30', 'breakfast', '10:15');
    const records = markHomeMealEaten({}, '2026-12-30', 'breakfast');
    const cleared = setDietMealTime(dated, '2026-12-30', 'breakfast', null);
    expect(cleared.days['2026-12-30']).toBeUndefined();
    expect(records['2026-12-30'].breakfast).toBe(true);
  });
});

describe('本地存储解析容错', () => {
  it('非对象与空值回退默认数据', () => {
    expect(parseDietData(null)).toEqual(EMPTY_DIET_DATA);
    expect(parseDietData([])).toEqual(EMPTY_DIET_DATA);
    expect(parseDietData('bad')).toEqual(EMPTY_DIET_DATA);
  });

  it('保留合法日期、窗口与餐次，丢弃非法字段并忽略未知餐次', () => {
    const parsed = parseDietData({
      defaultWindowStart: '09:30',
      days: {
        '2026-12-30': {
          windowStart: '10:00',
          meals: { breakfast: '10:15', lunch: '25:00', dinner: 123, snack: '12:00' },
        },
        '2026-12-29': { windowStart: '10:15', meals: { breakfast: '10:15' } },
        '2026-12-28': { windowStart: '11:00', meals: 'bad' },
        '2026-12-27': 'bad',
        'bad-date': { windowStart: '10:00', meals: {} },
      },
    });
    expect(parsed.defaultWindowStart).toBe('09:30');
    expect(parsed.days).toEqual({
      '2026-12-30': { windowStart: '10:00', meals: { breakfast: '10:15' } },
      '2026-12-28': { windowStart: '11:00', meals: {} },
    });
  });

  it('默认窗口非法时回退 10:00', () => {
    expect(parseDietData({ defaultWindowStart: '10:15', days: {} }).defaultWindowStart).toBe(
      '10:00',
    );
    expect(parseDietData({ defaultWindowStart: 123, days: 'bad' })).toEqual(EMPTY_DIET_DATA);
  });
});
