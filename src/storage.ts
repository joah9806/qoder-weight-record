// 本地存储模块：把打卡记录、主页与饮食日期范围、饮食窗口与餐次记录、计算页身高与营养素目标、自定义食物库以 JSON 形式持久化到设备，并校验读取值；不处理业务计算，后续可替换为云端实现。
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseHeightInput } from './bmi';
import {
  DEFAULT_HOME_RANGE,
  parseDateRangeSelection,
  type DateRangeSelection,
} from './dateRange';
import {
  DEFAULT_DIET_RANGE,
  EMPTY_DIET_DATA,
  parseDietData,
  type DietData,
} from './diet';
import { parseFoodList, type FoodItem } from './foods';
import { MACRO_KEYS, parsePerKgInput, type MacroKey } from './macros';
import { todayKey, type RecordsMap } from './records';

const STORAGE_KEY = 'qoder:records:v1';
const DIET_KEY = 'qoder:diet:v1';
const BMI_HEIGHT_KEY = 'qoder:bmi-height:v1';
const MACRO_RATES_KEY = 'qoder:macro-rates:v1';
const HOME_RANGE_KEY = 'qoder:home-range:v1';
const DIET_RANGE_KEY = 'qoder:diet-range:v1';
const FOODS_KEY = 'qoder:foods:v1';
let macroSaveQueue: Promise<void> = Promise.resolve();

function isRecordsMap(value: unknown): value is RecordsMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.values(value).every(
    (item) => typeof item === 'object' && item !== null && !Array.isArray(item),
  );
}

export async function loadRecords(): Promise<RecordsMap> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return isRecordsMap(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function saveRecords(records: RecordsMap): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (error) {
    console.warn('[Qoder] 保存记录失败', error);
  }
}

export async function loadDietData(): Promise<DietData> {
  try {
    const raw = await AsyncStorage.getItem(DIET_KEY);
    if (!raw) return EMPTY_DIET_DATA;
    const parsed: unknown = JSON.parse(raw);
    return parseDietData(parsed);
  } catch {
    return EMPTY_DIET_DATA;
  }
}

export async function saveDietData(data: DietData): Promise<void> {
  try {
    await AsyncStorage.setItem(DIET_KEY, JSON.stringify(data));
  } catch (error) {
    console.warn('[Qoder] 保存饮食记录失败', error);
  }
}

export async function loadBmiHeight(): Promise<string> {
  try {
    const raw = await AsyncStorage.getItem(BMI_HEIGHT_KEY);
    if (!raw) return '';
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'string') return '';
    const trimmed = parsed.trim();
    return parseHeightInput(trimmed) === null ? '' : trimmed;
  } catch {
    return '';
  }
}

// 合法身高直接保存，输入清空时删除已保存值，非法中间输入不覆盖原有记录
export async function saveBmiHeight(value: string): Promise<void> {
  try {
    const trimmed = value.trim();
    if (trimmed === '') {
      await AsyncStorage.removeItem(BMI_HEIGHT_KEY);
      return;
    }
    if (parseHeightInput(trimmed) === null) return;
    await AsyncStorage.setItem(BMI_HEIGHT_KEY, JSON.stringify(trimmed));
  } catch (error) {
    console.warn('[Qoder] 保存身高失败', error);
  }
}

export async function loadMacroRates(): Promise<Partial<Record<MacroKey, string>>> {
  try {
    const raw = await AsyncStorage.getItem(MACRO_RATES_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const rates: Partial<Record<MacroKey, string>> = {};
    for (const key of MACRO_KEYS) {
      const value = (parsed as Record<string, unknown>)[key];
      if (typeof value !== 'string') continue;
      const trimmed = value.trim();
      if (parsePerKgInput(trimmed) !== null) rates[key] = trimmed;
    }
    return rates;
  } catch {
    return {};
  }
}

// 按字段保存上次合法目标，清空该字段时删除其保存值，非法中间输入不覆盖；写入按顺序串行避免相互覆盖
export function saveMacroRate(key: MacroKey, value: string): Promise<void> {
  const task = macroSaveQueue.then(async () => {
    try {
      const trimmed = value.trim();
      if (trimmed !== '' && parsePerKgInput(trimmed) === null) return;
      const stored = await loadMacroRates();
      if (trimmed === '') {
        delete stored[key];
      } else {
        stored[key] = trimmed;
      }
      if (Object.keys(stored).length === 0) {
        await AsyncStorage.removeItem(MACRO_RATES_KEY);
        return;
      }
      await AsyncStorage.setItem(MACRO_RATES_KEY, JSON.stringify(stored));
    } catch (error) {
      console.warn('[Qoder] 保存营养素目标失败', error);
    }
  });
  macroSaveQueue = task;
  return task;
}

export async function loadHomeRange(): Promise<DateRangeSelection> {
  try {
    const raw = await AsyncStorage.getItem(HOME_RANGE_KEY);
    if (!raw) return DEFAULT_HOME_RANGE;
    const parsed: unknown = JSON.parse(raw);
    return parseDateRangeSelection(parsed, todayKey()) ?? DEFAULT_HOME_RANGE;
  } catch {
    return DEFAULT_HOME_RANGE;
  }
}

export async function saveHomeRange(selection: DateRangeSelection): Promise<void> {
  try {
    await AsyncStorage.setItem(HOME_RANGE_KEY, JSON.stringify(selection));
  } catch (error) {
    console.warn('[Qoder] 保存日期范围失败', error);
  }
}

export async function loadDietRange(): Promise<DateRangeSelection> {
  try {
    const raw = await AsyncStorage.getItem(DIET_RANGE_KEY);
    if (!raw) return DEFAULT_DIET_RANGE;
    const parsed: unknown = JSON.parse(raw);
    return parseDateRangeSelection(parsed, todayKey()) ?? DEFAULT_DIET_RANGE;
  } catch {
    return DEFAULT_DIET_RANGE;
  }
}

export async function saveDietRange(selection: DateRangeSelection): Promise<void> {
  try {
    await AsyncStorage.setItem(DIET_RANGE_KEY, JSON.stringify(selection));
  } catch (error) {
    console.warn('[Qoder] 保存饮食日期范围失败', error);
  }
}

export async function loadFoods(): Promise<FoodItem[]> {
  try {
    const raw = await AsyncStorage.getItem(FOODS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return parseFoodList(parsed);
  } catch {
    return [];
  }
}

export async function saveFoods(foods: FoodItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(FOODS_KEY, JSON.stringify(foods));
  } catch (error) {
    console.warn('[Qoder] 保存食物库失败', error);
  }
}
