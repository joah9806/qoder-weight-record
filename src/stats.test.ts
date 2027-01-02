// 数据统计单元测试：覆盖打卡天数、体重条数、饮食餐次、自定义食物与记录日期范围的统计规则。
import { describe, expect, it } from 'vitest';
import type { DietData } from './diet';
import type { FoodItem } from './foods';
import type { RecordsMap } from './records';
import { calculateHealthStats } from './stats';

const EMPTY_DIET: DietData = { days: {}, defaultWindowStart: '10:00' };

function food(id: string): FoodItem {
  return { id, name: '鸡胸肉', protein: 20, carbs: 0, fat: 5 };
}

describe('“我的”数据概览统计', () => {
  it('空数据时全部为 0 且没有记录日期', () => {
    expect(calculateHealthStats({}, EMPTY_DIET, [])).toEqual({
      checkinDays: 0,
      weightCount: 0,
      mealCount: 0,
      foodCount: 0,
      earliestDate: null,
      latestDate: null,
    });
  });

  it('统计打卡天数、体重条数与最早 / 最近日期', () => {
    const records: RecordsMap = {
      '2027-01-01': { weight: 150.5, breakfast: true },
      '2027-01-02': { lunch: true },
      '2027-01-03': { weight: 149.8 },
      '2027-01-04': { breakfast: false },
    };
    expect(calculateHealthStats(records, EMPTY_DIET, [])).toEqual({
      checkinDays: 3,
      weightCount: 2,
      mealCount: 0,
      foodCount: 0,
      earliestDate: '2027-01-01',
      latestDate: '2027-01-03',
    });
  });

  it('统计饮食餐次并把有餐次的日期计入记录日期范围', () => {
    const diet: DietData = {
      defaultWindowStart: '10:00',
      days: {
        '2026-12-31': { windowStart: '10:00', meals: { breakfast: '10:30', dinner: '18:00' } },
        '2027-01-02': { windowStart: '08:00', meals: { lunch: '12:15' } },
        '2027-01-03': { windowStart: '10:00', meals: {} },
      },
    };
    const records: RecordsMap = { '2027-01-02': { weight: 150, cardio: true } };
    expect(calculateHealthStats(records, diet, [food('a'), food('b')])).toEqual({
      checkinDays: 1,
      weightCount: 1,
      mealCount: 3,
      foodCount: 2,
      earliestDate: '2026-12-31',
      latestDate: '2027-01-02',
    });
  });

  it('忽略非法日期与空记录', () => {
    const records: RecordsMap = {
      'not-a-date': { weight: 150 },
      '2027-02-30': { breakfast: true },
      '2027-01-05': {},
    };
    const diet: DietData = {
      defaultWindowStart: '10:00',
      days: {
        'bad-key': { windowStart: '10:00', meals: { lunch: '12:00' } },
      },
    };
    expect(calculateHealthStats(records, diet, [])).toEqual({
      checkinDays: 0,
      weightCount: 0,
      mealCount: 0,
      foodCount: 0,
      earliestDate: null,
      latestDate: null,
    });
  });
});
