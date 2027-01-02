// 应用更新状态 Hook：负责启动时每 24 小时一次的自动检查、手动检查、更新弹窗开关、下载进度与取消、校验、调起安装器及状态文案；界面只读取状态并调用回调。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadUpdateCheckedAt, saveUpdateCheckedAt } from './storage';
import { UPDATE_MESSAGES, isUpdateCheckDue, type UpdateManifest } from './update';
import {
  checkForAppUpdate,
  downloadUpdateApk,
  isAndroidUpdateSupported,
  isUpdateCancelled,
  launchApkInstall,
  openInstallPermissionSettings,
  type DownloadedApk,
} from './updateService';

export type UpdateStage =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'installing'
  | 'installLaunched'
  | 'error';

export type UpdateStatus = {
  kind: 'info' | 'success' | 'error';
  text: string;
};

export type UpdateErrorAction = 'download' | 'install' | null;

export type AppUpdateController = {
  manifest: UpdateManifest | null;
  stage: UpdateStage;
  progress: number;
  status: UpdateStatus | null;
  modalVisible: boolean;
  errorMessage: string | null;
  errorAction: UpdateErrorAction;
  androidInstallSupported: boolean;
  checkManually: () => void;
  openModal: () => void;
  closeModal: () => void;
  startDownload: () => void;
  cancelDownload: () => void;
  installApk: () => void;
  openPermissionSettings: () => void;
};

function availableStatus(manifest: UpdateManifest): UpdateStatus {
  return { kind: 'info', text: `发现新版本 ${manifest.version}` };
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function useAppUpdate(): AppUpdateController {
  const [manifest, setManifest] = useState<UpdateManifest | null>(null);
  const [stage, setStageState] = useState<UpdateStage>('idle');
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorAction, setErrorAction] = useState<UpdateErrorAction>(null);
  const androidInstallSupported = useMemo(() => isAndroidUpdateSupported(), []);

  const mountedRef = useRef(true);
  const stageRef = useRef<UpdateStage>('idle');
  const manifestRef = useRef<UpdateManifest | null>(null);
  const checkingRef = useRef(false);
  const checkAbortRef = useRef<AbortController | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const downloadedApkRef = useRef<DownloadedApk | null>(null);
  const lastProgressPercentRef = useRef(-1);

  const setStage = useCallback((next: UpdateStage) => {
    stageRef.current = next;
    if (mountedRef.current) setStageState(next);
  }, []);

  const applyManifest = useCallback((next: UpdateManifest | null) => {
    manifestRef.current = next;
    if (mountedRef.current) setManifest(next);
  }, []);

  const runCheck = useCallback(
    async (manual: boolean) => {
      if (checkingRef.current) return;
      checkingRef.current = true;
      const controller = new AbortController();
      checkAbortRef.current = controller;
      if (manual) {
        setErrorMessage(null);
        setErrorAction(null);
        setStatus({ kind: 'info', text: '正在检查更新…' });
      }
      setStage('checking');
      try {
        const result = await checkForAppUpdate({ signal: controller.signal });
        if (!mountedRef.current) return;
        void saveUpdateCheckedAt(Date.now());
        if (result.status === 'available') {
          applyManifest(result.manifest);
          setStage('available');
          setStatus(availableStatus(result.manifest));
          if (manual) setModalVisible(true);
        } else {
          if (!downloadedApkRef.current) applyManifest(null);
          setStage(downloadedApkRef.current ? 'ready' : 'idle');
          setStatus({ kind: 'success', text: '已是最新版本' });
        }
      } catch (error) {
        if (!mountedRef.current || isUpdateCancelled(error)) return;
        const previous = manifestRef.current
          ? downloadedApkRef.current
            ? 'ready'
            : 'available'
          : 'idle';
        setStage(previous);
        // 自动检查失败保持静默，只有手动检查才在“关于”中提示失败原因
        if (manual) {
          setStatus({ kind: 'error', text: errorText(error, UPDATE_MESSAGES.checkFailed) });
        }
      } finally {
        checkingRef.current = false;
        if (checkAbortRef.current === controller) checkAbortRef.current = null;
      }
    },
    [applyManifest, setStage],
  );

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    void (async () => {
      const lastCheckedAt = await loadUpdateCheckedAt();
      if (cancelled || !mountedRef.current) return;
      if (!isUpdateCheckDue(lastCheckedAt, Date.now())) return;
      await runCheck(false);
    })();
    return () => {
      cancelled = true;
      mountedRef.current = false;
      checkAbortRef.current?.abort();
      downloadAbortRef.current?.abort();
    };
  }, [runCheck]);

  const openModal = useCallback(() => {
    if (!manifestRef.current) return;
    setModalVisible(true);
  }, []);

  const closeModal = useCallback(() => {
    const current = stageRef.current;
    if (current === 'downloading' || current === 'verifying' || current === 'installing') return;
    setModalVisible(false);
    if (current === 'error') {
      setErrorMessage(null);
      setErrorAction(null);
      if (downloadedApkRef.current) {
        setProgress(1);
        setStage('ready');
      } else {
        setProgress(0);
        setStage('available');
      }
      if (manifestRef.current) setStatus(availableStatus(manifestRef.current));
    } else if (current === 'installLaunched') {
      setStage('ready');
      if (manifestRef.current) setStatus(availableStatus(manifestRef.current));
    }
  }, [setStage]);

  const startDownload = useCallback(() => {
    const target = manifestRef.current;
    if (!target) return;
    const current = stageRef.current;
    if (current === 'downloading' || current === 'verifying' || current === 'installing') return;
    setErrorMessage(null);
    setErrorAction(null);
    setProgress(0);
    lastProgressPercentRef.current = -1;
    setStage('downloading');
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    void (async () => {
      try {
        const apk = await downloadUpdateApk(target, {
          signal: controller.signal,
          onProgress: (ratio) => {
            if (!mountedRef.current) return;
            const percent = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
            if (percent === lastProgressPercentRef.current) return;
            lastProgressPercentRef.current = percent;
            setProgress(percent / 100);
          },
          onVerifying: () => {
            if (mountedRef.current) setStage('verifying');
          },
        });
        if (!mountedRef.current) return;
        downloadedApkRef.current = apk;
        setProgress(1);
        setStage('ready');
      } catch (error) {
        if (!mountedRef.current) return;
        downloadedApkRef.current = null;
        setProgress(0);
        if (isUpdateCancelled(error)) {
          setStage('available');
          if (manifestRef.current) setStatus(availableStatus(manifestRef.current));
          return;
        }
        setErrorMessage(errorText(error, UPDATE_MESSAGES.downloadFailed));
        setErrorAction('download');
        setStage('error');
      } finally {
        if (downloadAbortRef.current === controller) downloadAbortRef.current = null;
      }
    })();
  }, [setStage]);

  const cancelDownload = useCallback(() => {
    downloadAbortRef.current?.abort();
  }, []);

  const installApk = useCallback(() => {
    const apk = downloadedApkRef.current;
    if (!apk) return;
    const current = stageRef.current;
    if (current === 'downloading' || current === 'verifying' || current === 'installing') return;
    setErrorMessage(null);
    setErrorAction(null);
    setStage('installing');
    void (async () => {
      try {
        await launchApkInstall(apk.contentUri);
        if (!mountedRef.current) return;
        setStage('installLaunched');
        setStatus({ kind: 'info', text: '已调起系统安装器' });
      } catch (error) {
        if (!mountedRef.current) return;
        setErrorMessage(errorText(error, UPDATE_MESSAGES.installFailed));
        setErrorAction('install');
        setStage('error');
      }
    })();
  }, [setStage]);

  const openPermissionSettings = useCallback(() => {
    void (async () => {
      try {
        await openInstallPermissionSettings();
      } catch (error) {
        if (!mountedRef.current) return;
        setErrorMessage(errorText(error, UPDATE_MESSAGES.permissionFailed));
        setErrorAction('install');
        setStage('error');
      }
    })();
  }, [setStage]);

  const checkManually = useCallback(() => {
    if (manifestRef.current) {
      openModal();
      return;
    }
    void runCheck(true);
  }, [openModal, runCheck]);

  return useMemo(
    () => ({
      manifest,
      stage,
      progress,
      status,
      modalVisible,
      errorMessage,
      errorAction,
      androidInstallSupported,
      checkManually,
      openModal,
      closeModal,
      startDownload,
      cancelDownload,
      installApk,
      openPermissionSettings,
    }),
    [
      androidInstallSupported,
      cancelDownload,
      checkManually,
      closeModal,
      errorAction,
      errorMessage,
      installApk,
      manifest,
      modalVisible,
      openModal,
      openPermissionSettings,
      progress,
      stage,
      startDownload,
      status,
    ],
  );
}
