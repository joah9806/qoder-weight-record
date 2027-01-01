// BMI 领域模块：身高校验、BMI 计算、中国成人 BMI 分类与全量记录最新体重查找；不负责界面渲染或数据存储。
import { isValidDateKey } from './dateRange';
import { formatWeight, type RecordsMap } from './records';

export type BmiCategory = 'underweight' | 'normal' | 'overweight' | 'obese';

export type LatestWeight = {
  weight: number;
  dateKey: string;
};

export type WeightDraft = {
  text: string;
  baseKey: string;
};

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

export function latestWeightKey(latestWeight?: LatestWeight): string {
  return latestWeight ? `${latestWeight.dateKey}:${latestWeight.weight}` : '';
}

// 从全部记录中找不晚于今天的最新一条有效体重，不受主页日期范围与回看天数限制
export function findLatestWeight(records: RecordsMap, today: string): LatestWeight | undefined {
  let latest: LatestWeight | undefined;
  for (const [dateKey, record] of Object.entries(records)) {
    if (!isValidDateKey(dateKey) || dateKey > today) continue;
    const weight = record?.weight;
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) continue;
    if (!latest || dateKey > latest.dateKey) {
      latest = { weight, dateKey };
    }
  }
  return latest;
}

// 手动体重只在最新体重基准未变化时生效；主页最新体重更新（含跨天后新录入）即自动切回最新值
export function resolveWeightInput(
  latestWeight: LatestWeight | undefined,
  draft: WeightDraft | null,
): { input: string; edited: boolean } {
  if (draft && draft.baseKey === latestWeightKey(latestWeight)) {
    return { input: draft.text, edited: true };
  }
  return {
    input: latestWeight ? formatWeight(latestWeight.weight) : '',
    edited: false,
  };
}
