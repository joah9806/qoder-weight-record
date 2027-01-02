// 应用更新平台服务模块：获取当前安装版本、拉取更新清单、下载安装包并校验大小与 SHA-256、调起系统安装器与 Unknown Sources 设置页；不负责弹窗状态与界面展示。
import { Platform } from 'react-native';
import { APP_VERSION, ANDROID_PACKAGE_NAME, UPDATE_MANIFEST_URL } from './config';
import {
  MAX_UPDATE_MANIFEST_BYTES,
  UPDATE_MESSAGES,
  isUpdateAvailable,
  parseUpdateManifest,
  type AppVersionInfo,
  type UpdateManifest,
} from './update';

const UPDATE_CHECK_TIMEOUT_MS = 12_000;
const ACTION_VIEW = 'android.intent.action.VIEW';
const FLAG_GRANT_READ_URI_PERMISSION = 1;

export type UpdateErrorCode =
  | 'network'
  | 'timeout'
  | 'manifest'
  | 'cancelled'
  | 'download'
  | 'verify'
  | 'unsupported'
  | 'install'
  | 'permission';

export class UpdateError extends Error {
  code: UpdateErrorCode;

  constructor(code: UpdateErrorCode, message: string) {
    super(message);
    this.name = 'UpdateError';
    this.code = code;
  }
}

export type UpdateCheckResult =
  | { status: 'available'; manifest: UpdateManifest; current: AppVersionInfo }
  | { status: 'up-to-date'; manifest: UpdateManifest; current: AppVersionInfo };

export type DownloadedApk = {
  uri: string;
  contentUri: string;
  size: number;
  sha256: string;
};

export type DownloadUpdateOptions = {
  onProgress?: (ratio: number) => void;
  onVerifying?: () => void;
  signal?: AbortSignal;
};

export function isAndroidUpdateSupported(): boolean {
  return Platform.OS === 'android';
}

export function isUpdateCancelled(error: unknown): boolean {
  return error instanceof UpdateError && error.code === 'cancelled';
}

function isAbortLike(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const name = 'name' in error ? String((error as { name?: unknown }).name) : '';
  const message = 'message' in error ? String((error as { message?: unknown }).message) : '';
  return name === 'AbortError' || /abort/i.test(name) || /aborted|canceled|cancelled/i.test(message);
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new UpdateError('cancelled', UPDATE_MESSAGES.cancelled);
}

// 仅正式安装的 Android 包使用原生版本号，Expo Go、Web 等环境回退到代码内版本号且不认为可覆盖安装
export async function getCurrentAppVersion(): Promise<AppVersionInfo> {
  if (Platform.OS === 'android') {
    try {
      const Application = await import('expo-application');
      if (Application.applicationId === ANDROID_PACKAGE_NAME) {
        const version = Application.nativeApplicationVersion;
        const build = Application.nativeBuildVersion;
        const versionCode = build !== null && /^\d+$/.test(build) ? Number.parseInt(build, 10) : 0;
        if (version && parseVersionFallback(version) && versionCode > 0) {
          return { version, versionCode };
        }
      }
    } catch (error) {
      console.warn('[Qoder] 读取应用版本失败', error);
    }
  }
  return { version: APP_VERSION, versionCode: 0 };
}

function parseVersionFallback(version: string): boolean {
  return /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version);
}

function appendCacheBuster(url: string, stamp: number): string {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}t=${stamp}`;
}

export async function fetchUpdateManifest(
  url: string = UPDATE_MANIFEST_URL,
  options: { signal?: AbortSignal } = {},
): Promise<UpdateManifest> {
  throwIfAborted(options.signal);
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, UPDATE_CHECK_TIMEOUT_MS);
  const handleExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', handleExternalAbort);
  try {
    const response = await fetch(appendCacheBuster(url, Date.now()), { signal: controller.signal });
    if (!response.ok) {
      throw new UpdateError('manifest', `${UPDATE_MESSAGES.checkFailed}（${response.status}）`);
    }
    const text = await response.text();
    if (text.length > MAX_UPDATE_MANIFEST_BYTES) {
      throw new UpdateError('manifest', UPDATE_MESSAGES.invalidManifest);
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new UpdateError('manifest', UPDATE_MESSAGES.invalidManifest);
    }
    const parsed = parseUpdateManifest(raw);
    if (!parsed.ok) throw new UpdateError('manifest', parsed.message);
    return parsed.manifest;
  } catch (error) {
    if (options.signal?.aborted) throw new UpdateError('cancelled', UPDATE_MESSAGES.cancelled);
    if (error instanceof UpdateError) throw error;
    if (timedOut) throw new UpdateError('timeout', UPDATE_MESSAGES.timeout);
    throw new UpdateError('network', UPDATE_MESSAGES.network);
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener('abort', handleExternalAbort);
  }
}

export async function checkForAppUpdate(
  options: { signal?: AbortSignal } = {},
): Promise<UpdateCheckResult> {
  const current = await getCurrentAppVersion();
  const manifest = await fetchUpdateManifest(UPDATE_MANIFEST_URL, options);
  return {
    status: isUpdateAvailable(manifest, current) ? 'available' : 'up-to-date',
    manifest,
    current,
  };
}

function safeDelete(file: { exists: boolean; delete: () => void }): void {
  try {
    if (file.exists) file.delete();
  } catch {
    // 缓存文件清理失败不影响后续重试
  }
}

// 缓存目录按清单版本保存安装包；下载后校验大小与 SHA-256，失败时删除损坏文件并按 urls 顺序尝试下一个地址
export async function downloadUpdateApk(
  manifest: UpdateManifest,
  options: DownloadUpdateOptions = {},
): Promise<DownloadedApk> {
  if (Platform.OS !== 'android') {
    throw new UpdateError('unsupported', UPDATE_MESSAGES.unsupported);
  }
  throwIfAborted(options.signal);
  const { File, Directory, Paths } = await import('expo-file-system');
  const updatesDir = new Directory(Paths.cache, 'updates');
  try {
    if (!updatesDir.exists) {
      updatesDir.create({ intermediates: true, idempotent: true });
    }
  } catch (error) {
    console.warn('[Qoder] 创建更新缓存目录失败', error);
    throw new UpdateError('download', UPDATE_MESSAGES.downloadFailed);
  }
  const destination = new File(updatesDir, `qoder-${manifest.version}-android.apk`);
  let lastError: UpdateError | null = null;
  for (const url of manifest.urls) {
    throwIfAborted(options.signal);
    try {
      safeDelete(destination);
      const task = File.createDownloadTask(url, destination, {
        signal: options.signal,
        onProgress: ({ bytesWritten, totalBytes }) => {
          const total = totalBytes > 0 ? totalBytes : manifest.apkSize;
          if (total <= 0) return;
          const ratio = Math.min(1, Math.max(0, bytesWritten / total));
          options.onProgress?.(ratio);
        },
      });
      const downloaded = await task.downloadAsync();
      throwIfAborted(options.signal);
      if (!downloaded || !destination.exists) {
        throw new UpdateError('download', UPDATE_MESSAGES.downloadFailed);
      }
      if (destination.size !== manifest.apkSize) {
        safeDelete(destination);
        lastError = new UpdateError('verify', UPDATE_MESSAGES.verifyFailed);
        continue;
      }
      options.onVerifying?.();
      const digest = (await destination.digest('SHA-256')).toLowerCase();
      throwIfAborted(options.signal);
      if (digest !== manifest.sha256) {
        safeDelete(destination);
        lastError = new UpdateError('verify', UPDATE_MESSAGES.verifyFailed);
        continue;
      }
      options.onProgress?.(1);
      return {
        uri: destination.uri,
        contentUri: destination.contentUri,
        size: manifest.apkSize,
        sha256: digest,
      };
    } catch (error) {
      safeDelete(destination);
      if (options.signal?.aborted || isUpdateCancelled(error) || isAbortLike(error)) {
        throw new UpdateError('cancelled', UPDATE_MESSAGES.cancelled);
      }
      if (error instanceof UpdateError && error.code === 'verify') {
        lastError = error;
        continue;
      }
      lastError = new UpdateError('download', UPDATE_MESSAGES.downloadFailed);
    }
  }
  throw lastError ?? new UpdateError('download', UPDATE_MESSAGES.downloadFailed);
}

// 通过 content:// URI 与临时读权限把缓存安装包交给系统安装器，startActivityAsync 会在用户返回应用后 resolve
export async function launchApkInstall(contentUri: string): Promise<void> {
  if (Platform.OS !== 'android') {
    throw new UpdateError('unsupported', UPDATE_MESSAGES.unsupported);
  }
  try {
    const IntentLauncher = await import('expo-intent-launcher');
    await IntentLauncher.startActivityAsync(ACTION_VIEW, {
      data: contentUri,
      type: 'application/vnd.android.package-archive',
      flags: FLAG_GRANT_READ_URI_PERMISSION,
    });
  } catch (error) {
    console.warn('[Qoder] 调起系统安装器失败', error);
    throw new UpdateError('install', UPDATE_MESSAGES.installFailed);
  }
}

export async function openInstallPermissionSettings(): Promise<void> {
  if (Platform.OS !== 'android') {
    throw new UpdateError('unsupported', UPDATE_MESSAGES.unsupported);
  }
  const IntentLauncher = await import('expo-intent-launcher');
  const packageUri = `package:${ANDROID_PACKAGE_NAME}`;
  try {
    await IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.MANAGE_UNKNOWN_APP_SOURCES,
      { data: packageUri },
    );
  } catch {
    try {
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS,
        { data: packageUri },
      );
    } catch (fallbackError) {
      console.warn('[Qoder] 打开安装权限设置失败', fallbackError);
      throw new UpdateError('permission', UPDATE_MESSAGES.permissionFailed);
    }
  }
}
