// 营养素领域模块：每公斤体重目标克数校验、每日蛋白质/碳水/脂肪摄入量计算、格式化与常见食物换算；不负责界面或记录存储。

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

// 克数统一四舍五入保留一位小数
export function formatGrams(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1);
}

export function formatKg(weightKg: number): string {
  return (Math.round(weightKg * 10) / 10).toFixed(1);
}

export function formatPerKg(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export type MacroEquivalent = {
  food: string;
  unit: string;
  nutrientGramsPerUnit: number;
};

// 常见食物换算基准：1 个鸡蛋约 6 g 蛋白质、1 碗米饭（约 150 g 熟米饭）约 39 g 碳水、1 汤匙食用油约 10 g 脂肪
export const MACRO_EQUIVALENTS: Record<MacroKey, MacroEquivalent> = {
  protein: { food: '鸡蛋', unit: '个', nutrientGramsPerUnit: 6 },
  carbs: { food: '米饭', unit: '碗', nutrientGramsPerUnit: 39 },
  fat: { food: '食用油', unit: '汤匙', nutrientGramsPerUnit: 10 },
};

export function calculateEquivalentCount(nutrientGrams: number, key: MacroKey): number {
  return nutrientGrams / MACRO_EQUIVALENTS[key].nutrientGramsPerUnit;
}

// 换算份数保留一位小数；0 显示 0，正数不足 0.05 份时显示“不足 0.1”
export function formatFoodEquivalent(nutrientGrams: number, key: MacroKey): string {
  const { food, unit } = MACRO_EQUIVALENTS[key];
  const count = calculateEquivalentCount(nutrientGrams, key);
  if (count <= 0) return `0 ${unit}${food}`;
  const tenths = Math.round((count + Number.EPSILON) * 10);
  if (tenths <= 0) return `不足 0.1 ${unit}${food}`;
  return `≈ ${(tenths / 10).toFixed(1)} ${unit}${food}`;
}

export function formatEquivalentBasis(key: MacroKey): string {
  const { unit, nutrientGramsPerUnit } = MACRO_EQUIVALENTS[key];
  return `${nutrientGramsPerUnit} g/${unit}`;
}
