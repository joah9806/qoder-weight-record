// 更新弹窗组件：以底部弹出面板展示新版本号、发布时间、安装包大小、更新内容，并按阶段显示下载进度、校验、安装引导、错误信息与重试 / 取消 / 权限设置操作；只读取状态并回调控制器，不直接下载或安装。
import { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_NAME } from '../config';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  usePressScaleValue,
  useReduceMotion,
} from '../motion';
import type { ThemeColors } from '../theme';
import { formatApkSize, formatUpdateDate, type UpdateManifest } from '../update';
import type { UpdateErrorAction, UpdateStage } from '../useAppUpdate';
import { useTheme } from '../useTheme';

type UpdateModalProps = {
  manifest: UpdateManifest;
  stage: UpdateStage;
  progress: number;
  errorMessage: string | null;
  errorAction: UpdateErrorAction;
  androidInstallSupported: boolean;
  onClose: () => void;
  onDownload: () => void;
  onCancelDownload: () => void;
  onInstall: () => void;
  onOpenPermissionSettings: () => void;
};

export function UpdateModal({
  manifest,
  stage,
  progress,
  errorMessage,
  errorAction,
  androidInstallSupported,
  onClose,
  onDownload,
  onCancelDownload,
  onInstall,
  onOpenPermissionSettings,
}: UpdateModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const backdropOpacity = useAnimatedValue(0);
  const sheetOpacity = useAnimatedValue(0);
  const sheetTranslateY = useAnimatedValue(reduceMotion ? 0 : 24);
  const enteredRef = useRef(false);
  const reduceMotionRef = useRef(reduceMotion);
  const closingRef = useRef(false);
  const {
    scale: confirmScale,
    onPressIn: handleConfirmPressIn,
    onPressOut: handleConfirmPressOut,
  } = usePressScaleValue(0.97, reduceMotion);

  useEffect(() => {
    if (enteredRef.current) return;
    enteredRef.current = true;
    const reduced = reduceMotionRef.current;
    const animations = [
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: MOTION.backdropIn,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetOpacity, {
        toValue: 1,
        duration: reduced ? MOTION.enter : MOTION.modalIn,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ];
    if (!reduced) {
      animations.push(
        Animated.timing(sheetTranslateY, {
          toValue: 0,
          duration: MOTION.modalIn,
          easing: EASE_OUT,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      );
    }
    Animated.parallel(animations).start();
  }, [backdropOpacity, sheetOpacity, sheetTranslateY]);

  useEffect(
    () => () => {
      backdropOpacity.stopAnimation();
      sheetOpacity.stopAnimation();
      sheetTranslateY.stopAnimation();
    },
    [backdropOpacity, sheetOpacity, sheetTranslateY],
  );

  const busy = stage === 'downloading' || stage === 'verifying' || stage === 'installing';
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  const showProgress = stage === 'downloading' || stage === 'verifying';
  const showError = stage === 'error' && errorMessage !== null;

  const closeWith = (action: () => void) => {
    if (closingRef.current) return;
    closingRef.current = true;
    const exitAnimations = [
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: MOTION.exit,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sheetOpacity, {
        toValue: 0,
        duration: MOTION.exit,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ];
    if (!reduceMotion) {
      exitAnimations.push(
        Animated.timing(sheetTranslateY, {
          toValue: 16,
          duration: MOTION.exit,
          easing: EASE_OUT,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      );
    }
    Animated.parallel(exitAnimations).start(({ finished }) => {
      if (finished) action();
    });
  };

  const handleDismiss = () => {
    if (busy) return;
    closeWith(onClose);
  };

  let statusText: string | null = null;
  let statusSuccess = false;
  if (stage === 'verifying') {
    statusText = '正在校验安装包…';
  } else if (stage === 'ready') {
    statusText = '安装包已下载并通过校验';
    statusSuccess = true;
  } else if (stage === 'installing') {
    statusText = '正在调起系统安装器…';
  } else if (stage === 'installLaunched') {
    statusText = `已调起系统安装器，请按系统提示完成安装。安装完成后重新打开${APP_NAME}。`;
    statusSuccess = true;
  }

  let hintText: string | null = null;
  if (stage === 'available' || stage === 'idle' || stage === 'checking') {
    hintText = '下载完成后会自动校验安装包，再由系统安装器完成安装。';
  } else if (stage === 'downloading') {
    hintText = '下载完成后会自动校验安装包，请保持网络连接。';
  } else if (stage === 'verifying') {
    hintText = '校验通过后即可调起系统安装器。';
  } else if (stage === 'ready') {
    hintText = '点击“安装更新”后，请在系统安装器中确认安装。';
  } else if (stage === 'installLaunched') {
    hintText = '安装完成后重新打开应用即可生效。';
  } else if (stage === 'error' && errorAction === 'install') {
    hintText = `如果系统提示禁止安装未知应用，请先在设置中允许“${APP_NAME}”安装应用。`;
  }

  const showPermissionLink =
    androidInstallSupported && (stage === 'ready' || (stage === 'error' && errorAction === 'install'));

  const cancelHidden = stage === 'installing' || stage === 'installLaunched';
  let cancelLabel = '稍后';
  if (stage === 'downloading' || stage === 'verifying') cancelLabel = '取消下载';
  else if (stage === 'ready') cancelLabel = '稍后安装';
  else if (stage === 'error') cancelLabel = '关闭';

  const confirmDisabled = stage === 'installing';
  let confirmLabel = '立即更新';
  if (stage === 'installing') confirmLabel = '正在安装…';
  else if (stage === 'installLaunched') confirmLabel = '完成';
  else if (stage === 'ready') confirmLabel = '安装更新';
  else if (stage === 'error') {
    confirmLabel =
      errorAction === 'install' ? '重试安装' : errorAction === 'download' ? '重试下载' : '关闭';
  }

  const handleCancel = () => {
    if (stage === 'downloading' || stage === 'verifying') {
      onCancelDownload();
      return;
    }
    closeWith(onClose);
  };

  const handleConfirm = () => {
    if (confirmDisabled) return;
    if (stage === 'installLaunched') {
      closeWith(onClose);
      return;
    }
    if (stage === 'ready') {
      onInstall();
      return;
    }
    if (stage === 'error') {
      if (errorAction === 'install') onInstall();
      else if (errorAction === 'download') onDownload();
      else closeWith(onClose);
      return;
    }
    onDownload();
  };

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={handleDismiss}
      statusBarTranslucent
    >
      <View style={styles.modalRoot}>
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]}
        />
        <View style={styles.sheetHost}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleDismiss}
            accessibilityRole="button"
            accessibilityLabel="关闭更新弹窗"
          />
          <Animated.View
            testID="update-modal-sheet"
            role="dialog"
            aria-modal
            accessibilityViewIsModal
            style={[
              styles.sheet,
              {
                paddingBottom: Math.max(insets.bottom, 20),
                opacity: sheetOpacity,
                transform: [{ translateY: sheetTranslateY }],
              },
            ]}
          >
            <Text testID="update-modal-title" style={styles.title}>
              {`发现新版本 ${manifest.version}`}
            </Text>
            <Text testID="update-modal-meta" style={styles.meta}>
              {`发布于 ${formatUpdateDate(manifest.publishedAt)} · ${formatApkSize(manifest.apkSize)}`}
            </Text>

            {manifest.changelog.length > 0 ? (
              <View testID="update-modal-changelog" style={styles.changelog}>
                <Text style={styles.changelogTitle}>更新内容</Text>
                <ScrollView
                  style={styles.changelogScroll}
                  contentContainerStyle={styles.changelogContent}
                  showsVerticalScrollIndicator={false}
                  nestedScrollEnabled
                >
                  {manifest.changelog.map((item, index) => (
                    <View key={`${index}-${item}`} style={styles.changelogRow}>
                      <View style={styles.bullet} />
                      <Text
                        testID={`update-modal-changelog-item-${index}`}
                        style={styles.changelogText}
                      >
                        {item}
                      </Text>
                    </View>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.body}>
              {showProgress ? (
                <View style={styles.progressGroup}>
                  <View
                    testID="update-modal-progress"
                    accessibilityRole="progressbar"
                    accessibilityValue={{ min: 0, max: 100, now: percent }}
                    style={styles.progressTrack}
                  >
                    <View style={[styles.progressFill, { width: `${percent}%` }]} />
                  </View>
                  {stage === 'downloading' ? (
                    <Text testID="update-modal-progress-text" style={styles.progressText}>
                      {`正在下载 ${percent}%`}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {statusText !== null ? (
                <Text
                  testID="update-modal-status"
                  accessibilityLiveRegion="polite"
                  style={[styles.statusText, statusSuccess && styles.statusSuccess]}
                >
                  {statusText}
                </Text>
              ) : null}

              {showError ? (
                <Text
                  testID="update-modal-error"
                  accessibilityLiveRegion="assertive"
                  style={styles.errorText}
                >
                  {errorMessage}
                </Text>
              ) : null}

              {hintText !== null ? (
                <Text testID="update-modal-hint" style={styles.hintText}>
                  {hintText}
                </Text>
              ) : null}

              {showPermissionLink ? (
                <Pressable
                  testID="update-modal-permission"
                  accessibilityRole="button"
                  onPress={onOpenPermissionSettings}
                  style={({ pressed }) => [styles.permissionButton, pressed && styles.controlPressed]}
                >
                  <Text style={styles.permissionText}>打开安装权限设置</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.actions}>
              {cancelHidden ? null : (
                <Pressable
                  testID="update-modal-cancel"
                  accessibilityRole="button"
                  onPress={handleCancel}
                  style={({ pressed }) => [styles.textButton, pressed && styles.controlPressed]}
                >
                  <Text style={styles.cancelText}>{cancelLabel}</Text>
                </Pressable>
              )}
              <Pressable
                testID="update-modal-confirm"
                accessibilityRole="button"
                accessibilityState={{ disabled: confirmDisabled }}
                disabled={confirmDisabled}
                onPress={handleConfirm}
                onPressIn={confirmDisabled ? undefined : handleConfirmPressIn}
                onPressOut={confirmDisabled ? undefined : handleConfirmPressOut}
              >
                <Animated.View
                  testID="update-modal-confirm-surface"
                  style={[
                    styles.confirmButton,
                    confirmDisabled && styles.confirmDisabled,
                    { transform: [{ scale: confirmScale }] },
                  ]}
                >
                  <Text style={styles.confirmText}>{confirmLabel}</Text>
                </Animated.View>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    modalRoot: {
      flex: 1,
    },
    backdrop: {
      backgroundColor: colors.backdrop,
    },
    sheetHost: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    sheet: {
      width: '100%',
      maxWidth: 460,
      alignSelf: 'center',
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      paddingHorizontal: 20,
      paddingTop: 20,
      backgroundColor: colors.surface,
    },
    title: {
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    meta: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    changelog: {
      marginTop: 14,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    changelogTitle: {
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    changelogScroll: {
      marginTop: 6,
      maxHeight: 168,
    },
    changelogContent: {
      gap: 8,
      paddingRight: 4,
    },
    changelogRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
    },
    bullet: {
      width: 4,
      height: 4,
      borderRadius: 2,
      marginTop: 8,
      backgroundColor: colors.accent,
    },
    changelogText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
    },
    body: {
      marginTop: 14,
      gap: 8,
    },
    progressGroup: {
      gap: 8,
    },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.headerSurface,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 3,
      backgroundColor: colors.accent,
    },
    progressText: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    statusText: {
      fontSize: 14,
      lineHeight: 21,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    statusSuccess: {
      color: colors.accent,
    },
    errorText: {
      fontSize: 14,
      lineHeight: 21,
      color: colors.danger,
    },
    hintText: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    permissionButton: {
      alignSelf: 'flex-start',
      minHeight: 36,
      borderRadius: 8,
      paddingHorizontal: 8,
      marginLeft: -8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    permissionText: {
      fontSize: 13,
      lineHeight: 19,
      fontWeight: '600',
      color: colors.info,
    },
    actions: {
      marginTop: 18,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 8,
    },
    controlPressed: {
      backgroundColor: colors.headerSurface,
    },
    textButton: {
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    confirmButton: {
      minHeight: 44,
      paddingHorizontal: 22,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
    confirmDisabled: {
      opacity: 0.55,
    },
    confirmText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
      color: colors.accentText,
    },
  });
}
