// 记录领域逻辑单元测试：覆盖日期范围、打卡切换、体重校验与格式化等纯函数。
import { describe, expect, it } from 'vitest';
import {
  buildRecentDateKeys,
  formatShortDate,
  formatWeight,
  parseRecordsMap,
  parseWeightInput,
  setWeight,
  toDateKey,
  todayKey,
  toggleCheck,
} from './records';

describe('最近日期范围', () => {
  it('从今天往前共 30 天，今天在最前，跨月正确', () => {
    const keys = buildRecentDateKeys('2026-12-27', 30);
    expect(keys).toHaveLength(30);
    expect(keys[0]).toBe('2026-12-27');
    expect(keys[1]).toBe('2026-12-26');
    expect(keys[26]).toBe('2026-12-01');
    expect(keys[27]).toBe('2026-11-30');
    expect(keys[keys.length - 1]).toBe('2026-11-28');
  });

  it('跨年正确，且严格从新到旧', () => {
    const keys = buildRecentDateKeys('2027-01-01', 30);
    expect(keys[0]).toBe('2027-01-01');
    expect(keys[keys.length - 1]).toBe('2026-12-03');
    const sorted = [...keys].sort().reverse();
    expect(keys).toEqual(sorted);
  });

  it('仅 1 天时只返回当天', () => {
    expect(buildRecentDateKeys('2026-12-27', 1)).toEqual(['2026-12-27']);
  });

  it('短日期格式为 MM-DD', () => {
    expect(formatShortDate('2027-01-05')).toBe('01-05');
    expect(formatShortDate('2026-12-28')).toBe('12-28');
  });

  it('todayKey 使用本地日期', () => {
    expect(todayKey(new Date(2027, 0, 5))).toBe('2027-01-05');
    expect(toDateKey({ year: 2027, month: 1, day: 5 })).toBe('2027-01-05');
  });
});

describe('打卡切换', () => {
  it('切换开关且不修改原对象', () => {
    const original = {};
    const once = toggleCheck(original, '2026-12-28', 'breakfast');
    expect(once['2026-12-28'].breakfast).toBe(true);
    expect(original).toEqual({});

    const twice = toggleCheck(once, '2026-12-28', 'breakfast');
    expect(twice['2026-12-28'].breakfast).toBe(false);
  });

  it('同一日期的多个字段互不影响', () => {
    const afterMeal = toggleCheck({}, '2026-12-28', 'lunch');
    const afterCardio = toggleCheck(afterMeal, '2026-12-28', 'cardio');
    expect(afterCardio['2026-12-28']).toEqual({ lunch: true, cardio: true });
  });
});

describe('体重读写', () => {
  it('写入、覆盖与清除体重', () => {
    const added = setWeight({}, '2026-12-28', 152.5);
    expect(added['2026-12-28'].weight).toBe(152.5);

    const overwritten = setWeight(added, '2026-12-28', 151);
    expect(overwritten['2026-12-28'].weight).toBe(151);

    const cleared = setWeight(overwritten, '2026-12-28', null);
    expect(cleared['2026-12-28']).toBeUndefined();
  });

  it('清除体重时保留当天其他打卡', () => {
    const withMeal = toggleCheck(setWeight({}, '2026-12-28', 152), '2026-12-28', 'dinner');
    const cleared = setWeight(withMeal, '2026-12-28', null);
    expect(cleared['2026-12-28']).toEqual({ dinner: true });
  });
});

describe('体重输入校验与格式化', () => {
  it('接受合法输入', () => {
    expect(parseWeightInput('150')).toBe(150);
    expect(parseWeightInput(' 72.5 ')).toBe(72.5);
    expect(parseWeightInput('0.1')).toBe(0.1);
    expect(parseWeightInput('999.9')).toBe(999.9);
  });

  it('拒绝非法输入', () => {
    expect(parseWeightInput('')).toBeNull();
    expect(parseWeightInput('abc')).toBeNull();
    expect(parseWeightInput('150.26')).toBeNull();
    expect(parseWeightInput('1000')).toBeNull();
    expect(parseWeightInput('0')).toBeNull();
    expect(parseWeightInput('-5')).toBeNull();
    expect(parseWeightInput('12.')).toBeNull();
  });

  it('统一格式化为一位小数', () => {
    expect(formatWeight(150)).toBe('150.0');
    expect(formatWeight(150.2)).toBe('150.2');
    expect(formatWeight(72.0)).toBe('72.0');
    expect(formatWeight(152.56)).toBe('152.6');
  });
});

describe('记录解析清洗', () => {
  it('非对象输入返回空记录', () => {
    expect(parseRecordsMap(null)).toEqual({});
    expect(parseRecordsMap([])).toEqual({});
    expect(parseRecordsMap('bad')).toEqual({});
  });

  it('只保留合法日期、有效体重与已勾选项目', () => {
    const parsed = parseRecordsMap({
      '2027-01-01': { weight: 150.26, breakfast: true, lunch: false, extra: 'x' },
      '2027-01-02': { weight: 0, cardio: true },
      '2027-01-03': { weight: 1000, dinner: true },
      '2027-01-04': { strength: 'yes' },
      '2027-01-05': {},
      '2027-02-30': { weight: 150 },
      'bad-date': { weight: 150 },
      '2027-01-06': 'broken',
      '2027-01-07': null,
    });
    expect(parsed).toEqual({
      '2027-01-01': { weight: 150.3, breakfast: true },
      '2027-01-02': { cardio: true },
      '2027-01-03': { dinner: true },
    });
  });
});
