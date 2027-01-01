// 食物库单元测试：校验每 100 g 营养素克数解析、食物表单校验（含重复名与合计上限）、格式化、存储解析和增删改。
import { describe, expect, it } from 'vitest';
import {
  FOOD_ERROR_MESSAGES,
  FOOD_NAME_MAX_LENGTH,
  addFood,
  createFoodId,
  foodToDraft,
  formatFoodMacros,
  formatFoodNutrient,
  parseFoodList,
  parseFoodNutrientInput,
  removeFood,
  updateFood,
  validateFoodDraft,
  type FoodItem,
} from './foods';

const chicken: FoodItem = {
  id: 'food-chicken',
  name: '鸡胸肉',
  protein: 23.1,
  carbs: 0,
  fat: 1.2,
};

const oats: FoodItem = {
  id: 'food-oats',
  name: '燕麦片',
  protein: 13.5,
  carbs: 61.6,
  fat: 6.7,
};

describe('parseFoodNutrientInput', () => {
  it('接受 0–100 的整数或一至两位小数，留空按 0 处理', () => {
    expect(parseFoodNutrientInput('')).toBe(0);
    expect(parseFoodNutrientInput('   ')).toBe(0);
    expect(parseFoodNutrientInput('0')).toBe(0);
    expect(parseFoodNutrientInput('23.1')).toBe(23.1);
    expect(parseFoodNutrientInput(' 0.05 ')).toBe(0.05);
    expect(parseFoodNutrientInput('100')).toBe(100);
    expect(parseFoodNutrientInput('100.00')).toBe(100);
  });

  it('拒绝越界、超过两位小数和非数字输入', () => {
    expect(parseFoodNutrientInput('-1')).toBeNull();
    expect(parseFoodNutrientInput('100.01')).toBeNull();
    expect(parseFoodNutrientInput('101')).toBeNull();
    expect(parseFoodNutrientInput('12.345')).toBeNull();
    expect(parseFoodNutrientInput('.5')).toBeNull();
    expect(parseFoodNutrientInput('12.')).toBeNull();
    expect(parseFoodNutrientInput('1,2')).toBeNull();
    expect(parseFoodNutrientInput('abc')).toBeNull();
  });
});

describe('validateFoodDraft', () => {
  it('校验通过时返回去空格后的名称与数值，留空营养素按 0 处理', () => {
    const result = validateFoodDraft({ name: '  鸡胸肉 ', protein: '23.1', carbs: '', fat: '1.2' });
    expect(result).toEqual({
      ok: true,
      fields: { name: '鸡胸肉', protein: 23.1, carbs: 0, fat: 1.2 },
    });
  });

  it('拒绝空名称、超长名称、越界克数、全零与合计超过 100 g', () => {
    expect(validateFoodDraft({ name: '   ', protein: '10', carbs: '', fat: '' })).toEqual({
      ok: false,
      message: FOOD_ERROR_MESSAGES.nameRequired,
    });
    expect(
      validateFoodDraft({
        name: '食'.repeat(FOOD_NAME_MAX_LENGTH + 1),
        protein: '10',
        carbs: '',
        fat: '',
      }),
    ).toEqual({ ok: false, message: FOOD_ERROR_MESSAGES.nameTooLong });
    expect(validateFoodDraft({ name: '鸡胸肉', protein: '100.01', carbs: '', fat: '' })).toEqual({
      ok: false,
      message: FOOD_ERROR_MESSAGES.nutrientRange,
    });
    expect(validateFoodDraft({ name: '鸡胸肉', protein: '', carbs: ' ', fat: '' })).toEqual({
      ok: false,
      message: FOOD_ERROR_MESSAGES.allZero,
    });
    expect(validateFoodDraft({ name: '鸡胸肉', protein: '40', carbs: '40', fat: '20.01' })).toEqual({
      ok: false,
      message: FOOD_ERROR_MESSAGES.totalExceeded,
    });
    expect(validateFoodDraft({ name: '食用油', protein: '', carbs: '', fat: '100' })).toEqual({
      ok: true,
      fields: { name: '食用油', protein: 0, carbs: 0, fat: 100 },
    });
  });

  it('拒绝同名食物（忽略首尾空格与英文大小写），编辑自身时允许保留原名', () => {
    const existing = [chicken, { ...oats, name: 'Oats', id: 'food-oats-en' }];
    expect(
      validateFoodDraft({ name: ' 鸡胸肉 ', protein: '10', carbs: '', fat: '' }, existing),
    ).toEqual({ ok: false, message: FOOD_ERROR_MESSAGES.duplicateName });
    expect(
      validateFoodDraft({ name: 'oats', protein: '10', carbs: '', fat: '' }, existing),
    ).toEqual({ ok: false, message: FOOD_ERROR_MESSAGES.duplicateName });
    expect(
      validateFoodDraft(
        { name: '鸡胸肉', protein: '24', carbs: '0', fat: '1.5' },
        existing,
        chicken.id,
      ),
    ).toEqual({
      ok: true,
      fields: { name: '鸡胸肉', protein: 24, carbs: 0, fat: 1.5 },
    });
  });
});

describe('格式化与编辑草稿', () => {
  it('营养素自然格式保留最多两位小数，汇总文案包含基准外的三项数值', () => {
    expect(formatFoodNutrient(0)).toBe('0');
    expect(formatFoodNutrient(23.1)).toBe('23.1');
    expect(formatFoodNutrient(0.05)).toBe('0.05');
    expect(formatFoodNutrient(100)).toBe('100');
    expect(formatFoodMacros(chicken)).toBe('蛋白质 23.1 g · 碳水 0 g · 脂肪 1.2 g');
    expect(formatFoodMacros(oats)).toBe('蛋白质 13.5 g · 碳水 61.6 g · 脂肪 6.7 g');
  });

  it('转换为编辑草稿时数值回填为输入文本', () => {
    expect(foodToDraft(oats)).toEqual({
      name: '燕麦片',
      protein: '13.5',
      carbs: '61.6',
      fat: '6.7',
    });
  });
});

describe('增删改与 ID 生成', () => {
  it('新食物排在最前，编辑保持位置，删除移除对应条目且不修改原数组', () => {
    const initial = [chicken];
    const added = addFood(initial, { name: '燕麦片', protein: 13.5, carbs: 61.6, fat: 6.7 }, oats.id);
    expect(added.map((food) => food.name)).toEqual(['燕麦片', '鸡胸肉']);
    expect(initial).toEqual([chicken]);

    const updated = updateFood(added, chicken.id, { name: '鸡胸肉', protein: 24, carbs: 0, fat: 1.5 });
    expect(updated.map((food) => food.name)).toEqual(['燕麦片', '鸡胸肉']);
    expect(updated[1]).toEqual({ id: chicken.id, name: '鸡胸肉', protein: 24, carbs: 0, fat: 1.5 });
    expect(updated[0]).toBe(added[0]);

    expect(removeFood(updated, oats.id)).toEqual([updated[1]]);
    expect(updateFood(updated, 'missing', { name: '无', protein: 1, carbs: 0, fat: 0 })).toEqual(
      updated,
    );
  });

  it('按时间戳生成 ID，同一毫秒内重复时追加递增后缀', () => {
    const now = 1_800_000_000_000;
    const base = `food-${now.toString(36)}`;
    expect(createFoodId([], now)).toBe(base);
    expect(createFoodId([{ ...chicken, id: base }], now)).toBe(`${base}-2`);
    expect(
      createFoodId(
        [
          { ...chicken, id: base },
          { ...oats, id: `${base}-2` },
        ],
        now,
      ),
    ).toBe(`${base}-3`);
  });
});

describe('parseFoodList', () => {
  it('保留合法条目并去除名称首尾空格，忽略结构或数值非法的条目', () => {
    const parsed = parseFoodList([
      chicken,
      { ...oats, name: '  燕麦片  ', id: ' food-oats ' },
      null,
      'bad',
      { ...chicken, id: '' },
      { ...chicken, id: 'food-chicken' },
      { ...chicken, id: 'food-no-name', name: '  ' },
      { ...chicken, id: 'food-long-name', name: '食'.repeat(FOOD_NAME_MAX_LENGTH + 1) },
      { ...chicken, id: 'food-bad-protein', protein: '23' },
      { ...chicken, id: 'food-too-high', fat: 100.1 },
      { ...chicken, id: 'food-too-precise', protein: 23.123 },
      { ...chicken, id: 'food-zero', protein: 0, carbs: 0, fat: 0 },
      { ...chicken, id: 'food-sum-high', protein: 40, carbs: 40, fat: 30 },
    ]);
    expect(parsed).toEqual([
      chicken,
      { ...oats, id: 'food-oats', name: '燕麦片' },
    ]);
  });

  it('非数组输入回退为空列表', () => {
    expect(parseFoodList(null)).toEqual([]);
    expect(parseFoodList({ foods: [chicken] })).toEqual([]);
    expect(parseFoodList('[]')).toEqual([]);
  });
});
