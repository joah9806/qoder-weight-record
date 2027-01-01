// 食物库领域模块：校验自定义食物名称与每 100 g 的蛋白质/碳水/脂肪克数，负责增删改、格式化与存储解析；不负责界面和本地存储读写。
import { MACRO_KEYS, MACRO_LABELS, type MacroKey } from './macros';

export const FOOD_NAME_MAX_LENGTH = 20;
export const FOOD_NUTRIENT_MAX = 100;
export const FOOD_BASIS_LABEL = '每 100 g';

export type FoodItem = {
  id: string;
  name: string;
  protein: number;
  carbs: number;
  fat: number;
};

export type FoodFields = Omit<FoodItem, 'id'>;

export type FoodDraft = {
  name: string;
  protein: string;
  carbs: string;
  fat: string;
};

export type FoodValidationResult =
  | { ok: true; fields: FoodFields }
  | { ok: false; message: string };

export const FOOD_ERROR_MESSAGES = {
  nameRequired: '请输入食物名称',
  nameTooLong: `食物名称最多 ${FOOD_NAME_MAX_LENGTH} 个字`,
  nutrientRange: '每项营养素请输入 0 - 100 之间的克数，可保留两位小数',
  allZero: '请至少填写一项大于 0 的营养素',
  totalExceeded: '每 100 g 中蛋白质、碳水、脂肪合计不能超过 100 g',
  duplicateName: '已有同名食物',
} as const;

// 每 100 g 营养素克数：留空按 0 处理，接受 0 - 100 且最多两位小数；格式不合法返回 null
export function parseFoodNutrientInput(input: string): number | null {
  const trimmed = input.trim();
  if (trimmed === '') return 0;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0 || value > FOOD_NUTRIENT_MAX) return null;
  return value;
}

export function formatFoodNutrient(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function formatFoodMacros(food: Pick<FoodItem, MacroKey>): string {
  return MACRO_KEYS.map((key) => `${MACRO_LABELS[key]} ${formatFoodNutrient(food[key])} g`).join(
    ' · ',
  );
}

export function foodToDraft(food: FoodItem): FoodDraft {
  return {
    name: food.name,
    protein: formatFoodNutrient(food.protein),
    carbs: formatFoodNutrient(food.carbs),
    fat: formatFoodNutrient(food.fat),
  };
}

function isDuplicateName(name: string, existingFoods: FoodItem[], editingId: string | null): boolean {
  const normalized = name.toLocaleLowerCase();
  return existingFoods.some(
    (food) => food.id !== editingId && food.name.toLocaleLowerCase() === normalized,
  );
}

export function validateFoodDraft(
  draft: FoodDraft,
  existingFoods: FoodItem[] = [],
  editingId: string | null = null,
): FoodValidationResult {
  const name = draft.name.trim();
  if (name === '') return { ok: false, message: FOOD_ERROR_MESSAGES.nameRequired };
  if (name.length > FOOD_NAME_MAX_LENGTH) {
    return { ok: false, message: FOOD_ERROR_MESSAGES.nameTooLong };
  }
  const protein = parseFoodNutrientInput(draft.protein);
  const carbs = parseFoodNutrientInput(draft.carbs);
  const fat = parseFoodNutrientInput(draft.fat);
  if (protein === null || carbs === null || fat === null) {
    return { ok: false, message: FOOD_ERROR_MESSAGES.nutrientRange };
  }
  const total = Math.round((protein + carbs + fat) * 100) / 100;
  if (total <= 0) return { ok: false, message: FOOD_ERROR_MESSAGES.allZero };
  if (total > FOOD_NUTRIENT_MAX) {
    return { ok: false, message: FOOD_ERROR_MESSAGES.totalExceeded };
  }
  if (isDuplicateName(name, existingFoods, editingId)) {
    return { ok: false, message: FOOD_ERROR_MESSAGES.duplicateName };
  }
  return { ok: true, fields: { name, protein, carbs, fat } };
}

// 以毫秒时间戳生成食物 ID；同一毫秒内重复添加时追加递增后缀
export function createFoodId(existingFoods: FoodItem[], now: number = Date.now()): string {
  const base = `food-${now.toString(36)}`;
  let candidate = base;
  let suffix = 2;
  while (existingFoods.some((food) => food.id === candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

// 新添加的食物排在最前面，方便立即看到刚添加的条目
export function addFood(existingFoods: FoodItem[], fields: FoodFields, id: string): FoodItem[] {
  return [{ id, ...fields }, ...existingFoods];
}

export function updateFood(
  existingFoods: FoodItem[],
  id: string,
  fields: FoodFields,
): FoodItem[] {
  return existingFoods.map((food) => (food.id === id ? { ...food, ...fields } : food));
}

export function removeFood(existingFoods: FoodItem[], id: string): FoodItem[] {
  return existingFoods.filter((food) => food.id !== id);
}

function isValidStoredNutrient(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= FOOD_NUTRIENT_MAX &&
    Math.abs(Math.round(value * 100) - value * 100) < 1e-6
  );
}

// 读取存储时忽略结构不合法的条目；缺失或损坏的数据回退为空列表由调用方处理
export function parseFoodList(value: unknown): FoodItem[] {
  if (!Array.isArray(value)) return [];
  const foods: FoodItem[] = [];
  const seenIds = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== 'string') continue;
    const id = item.id.trim();
    if (id === '' || seenIds.has(id)) continue;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (name === '' || name.length > FOOD_NAME_MAX_LENGTH) continue;
    if (
      !isValidStoredNutrient(item.protein) ||
      !isValidStoredNutrient(item.carbs) ||
      !isValidStoredNutrient(item.fat)
    ) {
      continue;
    }
    const protein = Math.round(item.protein * 100) / 100;
    const carbs = Math.round(item.carbs * 100) / 100;
    const fat = Math.round(item.fat * 100) / 100;
    const total = Math.round((protein + carbs + fat) * 100) / 100;
    if (total <= 0 || total > FOOD_NUTRIENT_MAX) continue;
    seenIds.add(id);
    foods.push({ id, name, protein, carbs, fat });
  }
  return foods;
}
