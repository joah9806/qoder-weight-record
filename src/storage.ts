// 本地存储模块：把打卡记录与计算页身高设置以 JSON 形式持久化到设备，并校验读取值；不处理业务计算，后续可替换为云端实现。
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseHeightInput } from './bmi';
import type { RecordsMap } from './records';

const STORAGE_KEY = 'qoder:records:v1';
const BMI_HEIGHT_KEY = 'qoder:bmi-height:v1';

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
