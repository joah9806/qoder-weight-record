// 日期范围领域逻辑单元测试：覆盖快捷范围、最近天数、自定义起止日期、全部范围、格式化与持久化校验。
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOME_RANGE,
  MAX_RECENT_DAYS,
  buildCalendarCells,
  createDateRangeDraft,
  daysBetweenDateKeys,
  formatRangeSummary,
  isValidCustomRange,
  isValidDateKey,
  parseDateRangeSelection,
  parseRecentDays,
  resolveDateRangeKeys,
  resolveHomeDateKeys,
  shiftCalendarMonth,
  shiftDateKey,
  type DateRangeSelection,
} from './dateRange';

describe('日期工具', () => {
  it('校验真实存在的日期键', () => {
    expect(isValidDateKey('2026-12-30')).toBe(true);
    expect(isValidDateKey('2028-02-29')).toBe(true);
    expect(isValidDateKey('2027-02-29')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('2026-12-1')).toBe(false);
    expect(isValidDateKey('bad')).toBe(false);
  });

  it('跨月跨年平移日期并计算天数差', () => {
    expect(shiftDateKey('2027-01-01', -1)).toBe('2026-12-31');
    expect(shiftDateKey('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetweenDateKeys('2026-12-01', '2026-12-30')).toBe(29);
    expect(daysBetweenDateKeys('2026-12-31', '2027-01-01')).toBe(1);
  });

  it('生成月历网格并平移月份', () => {
    const cells = buildCalendarCells(2026, 12);
    expect(cells).toHaveLength(42);
    expect(cells[0]).toBeNull();
    expect(cells[1]).toBe('2026-12-01');
    expect(cells[30]).toBe('2026-12-30');
    expect(cells[31]).toBe('2026-12-31');
    expect(cells[32]).toBeNull();
    expect(buildCalendarCells(2026, 2).filter(Boolean)).toHaveLength(28);
    expect(buildCalendarCells(2028, 2).filter(Boolean)).toHaveLength(29);
    expect(shiftCalendarMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftCalendarMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
  });

  it('解析最近天数输入', () => {
    expect(parseRecentDays('7')).toBe(7);
    expect(parseRecentDays(' 365 ')).toBe(365);
    expect(parseRecentDays('1')).toBe(1);
    expect(parseRecentDays('0')).toBeNull();
    expect(parseRecentDays('366')).toBeNull();
    expect(parseRecentDays('')).toBeNull();
    expect(parseRecentDays('abc')).toBeNull();
    expect(parseRecentDays('12.5')).toBeNull();
    expect(parseRecentDays('-3')).toBeNull();
  });
});

describe('主页日期范围生成', () => {
  const today = '2026-12-30';
  const records = {
    '2026-12-29': { weight: 152.1 },
    '2026-11-15': { breakfast: true },
    '2026-10-01': { weight: 153.0 },
    '2027-01-02': { weight: 150.0 },
  };

  it('默认最近 30 天，今天在最前', () => {
    const keys = resolveHomeDateKeys(DEFAULT_HOME_RANGE, today, records);
    expect(keys).toHaveLength(30);
    expect(keys[0]).toBe(today);
    expect(keys[29]).toBe('2026-12-01');
  });

  it('快捷近 7 天与自定义最近天数', () => {
    const week = resolveHomeDateKeys({ mode: 'recent', days: 7 }, today, records);
    expect(week).toEqual([
      '2026-12-30',
      '2026-12-29',
      '2026-12-28',
      '2026-12-27',
      '2026-12-26',
      '2026-12-25',
      '2026-12-24',
    ]);
    const ten = resolveHomeDateKeys({ mode: 'recent', days: 10 }, today, records);
    expect(ten).toHaveLength(10);
    expect(ten[9]).toBe('2026-12-21');
  });

  it('超出上限的最近天数被限制为 1–365', () => {
    expect(resolveHomeDateKeys({ mode: 'recent', days: 0 }, today, records)).toEqual([today]);
    expect(resolveHomeDateKeys({ mode: 'recent', days: 999 }, today, records)).toHaveLength(
      MAX_RECENT_DAYS,
    );
  });

  it('自定义起止日期按结束日到开始日倒序生成，且只到所选结束日', () => {
    const keys = resolveHomeDateKeys(
      { mode: 'custom', startDate: '2026-11-28', endDate: '2026-12-02' },
      today,
      records,
    );
    expect(keys).toEqual([
      '2026-12-02',
      '2026-12-01',
      '2026-11-30',
      '2026-11-29',
      '2026-11-28',
    ]);
  });

  it('自定义单日只显示一行', () => {
    const keys = resolveHomeDateKeys(
      { mode: 'custom', startDate: '2026-12-10', endDate: '2026-12-10' },
      today,
      records,
    );
    expect(keys).toEqual(['2026-12-10']);
  });

  it('全部范围从今天覆盖到最早一条记录，忽略未来记录', () => {
    const keys = resolveHomeDateKeys({ mode: 'all' }, today, records);
    expect(keys[0]).toBe(today);
    expect(keys[keys.length - 1]).toBe('2026-10-01');
    expect(keys).toHaveLength(daysBetweenDateKeys('2026-10-01', today) + 1);
  });

  it('全部范围没有记录时只显示今天', () => {
    expect(resolveHomeDateKeys({ mode: 'all' }, today, {})).toEqual([today]);
    expect(
      resolveHomeDateKeys({ mode: 'all' }, today, { '2027-01-02': { weight: 150 } }),
    ).toEqual([today]);
  });

  it('通用范围解析按给定的最早日期生成全部范围，非法最早日期回退为仅今天', () => {
    const keys = resolveDateRangeKeys({ mode: 'all' }, today, '2026-11-15');
    expect(keys[0]).toBe(today);
    expect(keys[keys.length - 1]).toBe('2026-11-15');
    expect(keys).toHaveLength(daysBetweenDateKeys('2026-11-15', today) + 1);
    expect(resolveDateRangeKeys({ mode: 'all' }, today)).toEqual([today]);
    expect(resolveDateRangeKeys({ mode: 'all' }, today, '2027-01-02')).toEqual([today]);
    expect(resolveDateRangeKeys({ mode: 'all' }, today, '1999-12-31')).toEqual([today]);
    expect(resolveDateRangeKeys({ mode: 'recent', days: 7 }, today)).toHaveLength(7);
    expect(
      resolveDateRangeKeys(
        { mode: 'custom', startDate: '2026-12-10', endDate: '2026-12-12' },
        today,
      ),
    ).toEqual(['2026-12-12', '2026-12-11', '2026-12-10']);
  });

  it('自定义范围结束日超过今天时截止到今天，起止顺序错误时安全回退', () => {
    const clamped = resolveHomeDateKeys(
      { mode: 'custom', startDate: '2026-12-20', endDate: '2027-01-05' },
      today,
      records,
    );
    expect(clamped[0]).toBe(today);
    expect(clamped[clamped.length - 1]).toBe('2026-12-20');
    expect(clamped).toHaveLength(11);
    expect(
      resolveHomeDateKeys(
        { mode: 'custom', startDate: '2026-12-20', endDate: '2026-12-10' },
        today,
        records,
      ),
    ).toEqual([today]);
    expect(
      resolveHomeDateKeys(
        { mode: 'custom', startDate: '1999-12-31', endDate: '2000-01-05' },
        today,
        records,
      ),
    ).toEqual([today]);
  });
});

describe('日期范围展示、草稿与持久化校验', () => {
  const today = '2026-12-30';

  it('格式化当前范围摘要', () => {
    expect(formatRangeSummary({ mode: 'recent', days: 30 })).toBe('近30天');
    expect(formatRangeSummary({ mode: 'recent', days: 45 })).toBe('近45天');
    expect(formatRangeSummary({ mode: 'all' })).toBe('全部记录');
    expect(
      formatRangeSummary({ mode: 'custom', startDate: '2026-12-01', endDate: '2026-12-10' }),
    ).toBe('12-01 至 12-10');
    expect(
      formatRangeSummary({ mode: 'custom', startDate: '2026-12-25', endDate: '2026-12-25' }),
    ).toBe('12-25');
    expect(
      formatRangeSummary({ mode: 'custom', startDate: '2026-12-25', endDate: '2027-01-05' }),
    ).toBe('2026-12-25 至 2027-01-05');
  });

  it('校验自定义范围：开始不晚于结束、结束不晚于今天、不早于 2000 年', () => {
    expect(isValidCustomRange('2026-12-01', '2026-12-30', today)).toBe(true);
    expect(isValidCustomRange('2026-12-31', '2026-12-31', today)).toBe(false);
    expect(isValidCustomRange('2026-12-30', '2026-12-01', today)).toBe(false);
    expect(isValidCustomRange('1999-12-31', '2026-12-30', today)).toBe(false);
    expect(isValidCustomRange('2026-02-30', '2026-02-30', today)).toBe(false);
  });

  it('生成编辑草稿：根据当前选择带入最近天数与自定义默认日期', () => {
    expect(createDateRangeDraft({ mode: 'recent', days: 7 }, today)).toEqual({
      mode: 'recent',
      daysText: '7',
      startDate: '2026-12-24',
      endDate: '2026-12-30',
    });
    expect(createDateRangeDraft({ mode: 'all' }, today, '2026-11-15')).toEqual({
      mode: 'all',
      daysText: '30',
      startDate: '2026-11-15',
      endDate: '2026-12-30',
    });
    expect(createDateRangeDraft({ mode: 'all' }, today)).toEqual({
      mode: 'all',
      daysText: '30',
      startDate: '2026-12-01',
      endDate: '2026-12-30',
    });
    expect(
      createDateRangeDraft(
        { mode: 'custom', startDate: '2026-12-02', endDate: '2026-12-09' },
        today,
      ),
    ).toEqual({
      mode: 'custom',
      daysText: '30',
      startDate: '2026-12-02',
      endDate: '2026-12-09',
    });
  });

  it('校验本地存储的范围值，非法输入返回 null', () => {
    expect(parseDateRangeSelection({ mode: 'recent', days: 45 }, today)).toEqual({
      mode: 'recent',
      days: 45,
    } satisfies DateRangeSelection);
    expect(parseDateRangeSelection({ mode: 'all' }, today)).toEqual({ mode: 'all' });
    expect(
      parseDateRangeSelection(
        { mode: 'custom', startDate: '2026-12-01', endDate: '2026-12-10' },
        today,
      ),
    ).toEqual({ mode: 'custom', startDate: '2026-12-01', endDate: '2026-12-10' });

    expect(parseDateRangeSelection(null, today)).toBeNull();
    expect(parseDateRangeSelection([], today)).toBeNull();
    expect(parseDateRangeSelection({ mode: 'recent', days: 0 }, today)).toBeNull();
    expect(parseDateRangeSelection({ mode: 'recent', days: 366 }, today)).toBeNull();
    expect(parseDateRangeSelection({ mode: 'recent', days: 1.5 }, today)).toBeNull();
    expect(parseDateRangeSelection({ mode: 'recent', days: '30' }, today)).toBeNull();
    expect(parseDateRangeSelection({ mode: 'other' }, today)).toBeNull();
    expect(
      parseDateRangeSelection(
        { mode: 'custom', startDate: '2026-12-10', endDate: '2026-12-01' },
        today,
      ),
    ).toBeNull();
    expect(
      parseDateRangeSelection(
        { mode: 'custom', startDate: '2026-12-01', endDate: '2027-01-05' },
        today,
      ),
    ).toBeNull();
  });
});
