// 数据统计模块：根据打卡记录、饮食记录与自定义食物库计算“我的”页数据概览；不涉及界面与存储。
import { isValidDateKey } from './dateRange';
import { DIET_MEALS, type DietData } from './diet';
import type { FoodItem } from './foods';
import { CHECK_FIELDS, type RecordsMap } from './records';

export type HealthStats = {
  checkinDays: number;
  weightCount: number;
  mealCount: number;
  foodCount: number;
  earliestDate: string | null;
  latestDate: string | null;
};

export function calculateHealthStats(
  records: RecordsMap,
  dietData: DietData,
  foods: FoodItem[],
): HealthStats {
  let checkinDays = 0;
  let weightCount = 0;
  let mealCount = 0;
  let earliestDate: string | null = null;
  let latestDate: string | null = null;
  const trackDate = (dateKey: string) => {
    if (earliestDate === null || dateKey < earliestDate) earliestDate = dateKey;
    if (latestDate === null || dateKey > latestDate) latestDate = dateKey;
  };

  for (const [dateKey, record] of Object.entries(records)) {
    if (!isValidDateKey(dateKey)) continue;
    const hasWeight =
      typeof record.weight === 'number' && Number.isFinite(record.weight) && record.weight > 0;
    const hasCheck = CHECK_FIELDS.some((field) => record[field] === true);
    if (!hasWeight && !hasCheck) continue;
    checkinDays += 1;
    if (hasWeight) weightCount += 1;
    trackDate(dateKey);
  }

  for (const [dateKey, day] of Object.entries(dietData.days)) {
    if (!isValidDateKey(dateKey)) continue;
    let dayMeals = 0;
    for (const meal of DIET_MEALS) {
      const time = day?.meals?.[meal];
      if (typeof time === 'string' && time !== '') dayMeals += 1;
    }
    if (dayMeals === 0) continue;
    mealCount += dayMeals;
    trackDate(dateKey);
  }

  return {
    checkinDays,
    weightCount,
    mealCount,
    foodCount: foods.length,
    earliestDate,
    latestDate,
  };
}
