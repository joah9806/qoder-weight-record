// 备份文件读写模块：Web 端通过浏览器下载与文件选择完成导出和导入读取，Android / iOS 端写入缓存文件并调用系统分享与文档选择器；不负责备份内容的生成、校验与本地存储覆盖。
import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import {
  BACKUP_ERROR_MESSAGES,
  MAX_BACKUP_FILE_BYTES,
  buildBackupFilename,
  createBackup,
  parseBackupText,
  serializeBackup,
  type BackupFile,
  type BackupSummary,
} from './backup';
import { APP_VERSION } from './config';
import { loadAllData } from './storage';

export type ExportBackupResult =
  | { ok: true; filename: string; method: 'download' | 'share' | 'saved'; uri?: string }
  | { ok: false; message: string };

export type PickBackupResult =
  | { status: 'canceled' }
  | { status: 'ok'; backup: BackupFile; summary: BackupSummary; filename: string }
  | { status: 'error'; message: string };

function downloadWebFile(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function exportBackup(now: Date = new Date()): Promise<ExportBackupResult> {
  try {
    const data = await loadAllData();
    const backup = createBackup(data, { exportedAt: now, appVersion: APP_VERSION });
    const text = serializeBackup(backup);
    const filename = buildBackupFilename(now);
    if (Platform.OS === 'web') {
      downloadWebFile(filename, text);
      return { ok: true, filename, method: 'download' };
    }
    const { File, Paths } = await import('expo-file-system');
    const file = new File(Paths.cache, filename);
    if (file.exists) file.delete();
    file.create();
    await file.write(text);
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/json',
        dialogTitle: '导出备份',
        UTI: 'public.json',
      });
      return { ok: true, filename, method: 'share', uri: file.uri };
    }
    return { ok: true, filename, method: 'saved', uri: file.uri };
  } catch (error) {
    console.warn('[Qoder] 导出备份失败', error);
    return { ok: false, message: '导出失败，请稍后重试' };
  }
}

async function readPickedAssetText(asset: DocumentPicker.DocumentPickerAsset): Promise<string> {
  if (Platform.OS === 'web') {
    if (asset.file) return await asset.file.text();
    const response = await fetch(asset.uri);
    return await response.text();
  }
  const { File } = await import('expo-file-system');
  const file = new File(asset.uri);
  return await file.text();
}

export async function pickBackupFile(today: string): Promise<PickBackupResult> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
      multiple: false,
      base64: false,
    });
    if (result.canceled) return { status: 'canceled' };
    const asset = result.assets[0];
    if (!asset) return { status: 'canceled' };
    if (typeof asset.size === 'number' && asset.size > MAX_BACKUP_FILE_BYTES) {
      return { status: 'error', message: BACKUP_ERROR_MESSAGES.tooLarge };
    }
    const text = await readPickedAssetText(asset);
    const parsed = parseBackupText(text, today);
    if (!parsed.ok) return { status: 'error', message: parsed.message };
    return {
      status: 'ok',
      backup: parsed.backup,
      summary: parsed.summary,
      filename: asset.name,
    };
  } catch (error) {
    console.warn('[Qoder] 读取备份文件失败', error);
    return { status: 'error', message: '读取文件失败，请重试' };
  }
}
