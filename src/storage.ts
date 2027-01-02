// 本地存储模块：把打卡记录、主页与饮食日期范围、饮食窗口与餐次记录、计算页身高与营养素目标、自定义食物库以 JSON 形式持久化到设备，并校验读取值；同时保存应用更新上次检查时间，并提供全部用户数据的读取、整体覆盖与清空，供“我的”栏目备份与迁移使用。
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BackupData } from './backup';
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
import { parseRecordsMap, todayKey, type RecordsMap } from './records';

const STORAGE_KEY = 'qoder:records:v1';
const DIET_KEY = 'qoder:diet:v1';
const BMI_HEIGHT_KEY = 'qoder:bmi-height:v1';
const MACRO_RATES_KEY = 'qoder:macro-rates:v1';
const HOME_RANGE_KEY = 'qoder:home-range:v1';
const DIET_RANGE_KEY = 'qoder:diet-range:v1';
const FOODS_KEY = 'qoder:foods:v1';
const UPDATE_CHECK_KEY = 'qoder:update-check:v1';
const ALL_STORAGE_KEYS = [
  STORAGE_KEY,
  DIET_KEY,
  BMI_HEIGHT_KEY,
  MACRO_RATES_KEY,
  HOME_RANGE_KEY,
  DIET_RANGE_KEY,
  FOODS_KEY,
];
let writeQueue: Promise<unknown> = Promise.resolve();

// 串行执行写入任务，避免整体导入 / 清空与营养素目标等单项保存相互覆盖
function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function loadRecords(): Promise<RecordsMap> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parseRecordsMap(parsed);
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
  return enqueueWrite(async () => {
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

// 上次成功检查更新的时间戳独立保存，清空用户数据时不清除，避免清空后立刻重复请求更新清单
export async function loadUpdateCheckedAt(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(UPDATE_CHECK_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'number' || !Number.isFinite(parsed) || parsed <= 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveUpdateCheckedAt(timestamp: number): Promise<void> {
  return enqueueWrite(async () => {
    try {
      await AsyncStorage.setItem(UPDATE_CHECK_KEY, JSON.stringify(timestamp));
    } catch (error) {
      console.warn('[Qoder] 保存更新检查时间失败', error);
    }
  });
}

export async function loadAllData(): Promise<BackupData> {
  const [records, diet, foods, bmiHeight, macroRates, homeRange, dietRange] = await Promise.all([
    loadRecords(),
    loadDietData(),
    loadFoods(),
    loadBmiHeight(),
    loadMacroRates(),
    loadHomeRange(),
    loadDietRange(),
  ]);
  return { records, diet, foods, settings: { bmiHeight, macroRates, homeRange, dietRange } };
}

// 以导入数据整体覆盖本机全部存储键，非法身高与目标值按空值处理；返回是否写入成功
export function saveAllData(data: BackupData): Promise<boolean> {
  return enqueueWrite(async () => {
    try {
      const pairs: [string, string][] = [
        [STORAGE_KEY, JSON.stringify(data.records)],
        [DIET_KEY, JSON.stringify(data.diet)],
        [FOODS_KEY, JSON.stringify(data.foods)],
        [HOME_RANGE_KEY, JSON.stringify(data.settings.homeRange)],
        [DIET_RANGE_KEY, JSON.stringify(data.settings.dietRange)],
      ];
      const removeKeys: string[] = [];
      const trimmedHeight = data.settings.bmiHeight.trim();
      if (trimmedHeight !== '' && parseHeightInput(trimmedHeight) !== null) {
        pairs.push([BMI_HEIGHT_KEY, JSON.stringify(trimmedHeight)]);
      } else {
        removeKeys.push(BMI_HEIGHT_KEY);
      }
      const macroRates: Partial<Record<MacroKey, string>> = {};
      for (const key of MACRO_KEYS) {
        const value = data.settings.macroRates[key];
        if (typeof value !== 'string') continue;
        const trimmed = value.trim();
        if (trimmed !== '' && parsePerKgInput(trimmed) !== null) macroRates[key] = trimmed;
      }
      if (Object.keys(macroRates).length > 0) {
        pairs.push([MACRO_RATES_KEY, JSON.stringify(macroRates)]);
      } else {
        removeKeys.push(MACRO_RATES_KEY);
      }
      await AsyncStorage.multiSet(pairs);
      if (removeKeys.length > 0) await AsyncStorage.multiRemove(removeKeys);
      return true;
    } catch (error) {
      console.warn('[Qoder] 保存全部数据失败', error);
      return false;
    }
  });
}

// 清空本机全部应用数据，返回是否清空成功
export function clearAllData(): Promise<boolean> {
  return enqueueWrite(async () => {
    try {
      await AsyncStorage.multiRemove(ALL_STORAGE_KEYS);
      return true;
    } catch (error) {
      console.warn('[Qoder] 清空本机数据失败', error);
      return false;
    }
  });
}
