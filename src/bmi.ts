// BMI 领域模块：身高校验、BMI 计算与中国成人 BMI 分类；不负责界面渲染或数据存储。

export type BmiCategory = 'underweight' | 'normal' | 'overweight' | 'obese';

export const BMI_CATEGORY_LABELS: Record<BmiCategory, string> = {
  underweight: '偏瘦',
  normal: '正常',
  overweight: '超重',
  obese: '肥胖',
};

export const BMI_RANGES: { category: BmiCategory; range: string }[] = [
  { category: 'underweight', range: '< 18.5' },
  { category: 'normal', range: '18.5 – 23.9' },
  { category: 'overweight', range: '24.0 – 27.9' },
  { category: 'obese', range: '≥ 28.0' },
];

// 身高接受 50.0 - 250.0 cm，最多一位小数；格式不合法返回 null
export function parseHeightInput(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d{2,3}(\.\d)?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 50 || value > 250) return null;
  return value;
}

// 体重以斤传入，按 1 斤 = 0.5 kg、身高 cm 换算为 m 后计算 BMI
export function calculateBmi(heightCm: number, weightJin: number): number {
  const weightKg = weightJin * 0.5;
  const heightM = heightCm / 100;
  return weightKg / (heightM * heightM);
}

export function classifyBmi(bmi: number): BmiCategory {
  if (bmi < 18.5) return 'underweight';
  if (bmi < 24) return 'normal';
  if (bmi < 28) return 'overweight';
  return 'obese';
}

export function formatBmi(bmi: number): string {
  return bmi.toFixed(1);
}
