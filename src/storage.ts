// 本地存储模块：把打卡记录以 JSON 形式持久化到设备；不处理业务规则，后续可替换为云端实现。
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RecordsMap } from './records';

const STORAGE_KEY = 'qoder:records:v1';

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
