// 确认弹窗组件：以底部弹出面板展示标题、说明与可选详情行，支持取消与确认（危险操作使用警示色）；只回调用户选择，不执行业务逻辑。
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  usePressScaleValue,
  useReduceMotion,
} from '../motion';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

export type ConfirmDetail = {
  label: string;
  value: string;
};

type ConfirmModalProps = {
  testIDPrefix: string;
  title: string;
  message: string;
  details?: ConfirmDetail[];
  cancelLabel?: string;
  confirmLabel: string;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ConfirmModal({
  testIDPrefix,
  title,
  message,
  details,
  cancelLabel = '取消',
  confirmLabel,
  destructive = false,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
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

  const handleCancel = () => closeWith(onCancel);

  return (
    <Modal visible transparent animationType="none" onRequestClose={handleCancel} statusBarTranslucent>
      <View style={styles.modalRoot}>
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]}
        />
        <View style={styles.sheetHost}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleCancel}
            accessibilityRole="button"
            accessibilityLabel="关闭确认弹窗"
          />
          <Animated.View
            testID={`${testIDPrefix}-sheet`}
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
            <Text testID={`${testIDPrefix}-title`} style={styles.title}>
              {title}
            </Text>
            <Text testID={`${testIDPrefix}-message`} style={styles.message}>
              {message}
            </Text>
            {details && details.length > 0 ? (
              <View style={styles.details}>
                {details.map((item, index) => (
                  <View key={item.label}>
                    {index > 0 ? <View style={styles.detailDivider} /> : null}
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>{item.label}</Text>
                      <Text
                        testID={`${testIDPrefix}-detail-${item.label}`}
                        style={styles.detailValue}
                      >
                        {item.value}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={styles.actions}>
              <Pressable
                testID={`${testIDPrefix}-cancel`}
                accessibilityRole="button"
                onPress={handleCancel}
                style={({ pressed }) => [styles.textButton, pressed && styles.controlPressed]}
              >
                <Text style={styles.cancelText}>{cancelLabel}</Text>
              </Pressable>
              <Pressable
                testID={`${testIDPrefix}-confirm`}
                accessibilityRole="button"
                onPress={() => closeWith(onConfirm)}
                onPressIn={handleConfirmPressIn}
                onPressOut={handleConfirmPressOut}
              >
                <Animated.View
                  testID={`${testIDPrefix}-confirm-surface`}
                  style={[
                    styles.confirmButton,
                    destructive ? styles.confirmDanger : styles.confirmAccent,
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
    message: {
      marginTop: 10,
      fontSize: 14,
      lineHeight: 21,
      color: colors.textSecondary,
    },
    details: {
      marginTop: 14,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      paddingHorizontal: 14,
    },
    detailDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    detailRow: {
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 12,
    },
    detailLabel: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.textMuted,
    },
    detailValue: {
      flex: 1,
      textAlign: 'right',
      fontSize: 13,
      lineHeight: 19,
      fontWeight: '500',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    actions: {
      marginTop: 20,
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
    },
    confirmAccent: {
      backgroundColor: colors.accent,
    },
    confirmDanger: {
      backgroundColor: colors.danger,
    },
    confirmText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
      color: colors.accentText,
    },
  });
}
