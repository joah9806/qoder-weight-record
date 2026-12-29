// 营养素领域模块：每公斤体重目标克数校验、每日蛋白质/碳水/脂肪摄入量计算与格式化；不负责界面或记录存储。

export type MacroKey = 'protein' | 'carbs' | 'fat';

export const MACRO_KEYS: MacroKey[] = ['protein', 'carbs', 'fat'];

export const MACRO_LABELS: Record<MacroKey, string> = {
  protein: '蛋白质',
  carbs: '碳水',
  fat: '脂肪',
};

// 默认示例目标（g/kg）：蛋白质 0.5、碳水 0.8、脂肪 0.6
export const DEFAULT_MACRO_RATES: Record<MacroKey, number> = {
  protein: 0.5,
  carbs: 0.8,
  fat: 0.6,
};

export type MacroRates = Record<MacroKey, number>;
export type MacroGrams = Record<MacroKey, number>;

// 每公斤目标克数接受 0 - 20，最多两位小数；格式不合法返回 null
export function parsePerKgInput(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0 || value > 20) return null;
  return value;
}

// 1 斤 = 0.5 kg
export function jinToKg(weightJin: number): number {
  return weightJin * 0.5;
}

export function calculateDailyMacros(weightKg: number, rates: MacroRates): MacroGrams {
  return {
    protein: weightKg * rates.protein,
    carbs: weightKg * rates.carbs,
    fat: weightKg * rates.fat,
  };
}

// 克数四舍五入保留一位小数，整数省略小数位
export function formatGrams(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function formatKg(weightKg: number): string {
  return (Math.round(weightKg * 10) / 10).toFixed(1);
}

export function formatPerKg(value: number): string {
  return String(Math.round(value * 100) / 100);
}
