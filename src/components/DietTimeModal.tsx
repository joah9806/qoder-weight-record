// 饮食时间记录面板：以底部弹出面板预填或修改某一餐时间，支持 ±15 分钟步进、设为现在、实时窗口状态预览与清除；只提交结果，不直接读写存储或主页打卡。
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DIET_MEAL_LABELS,
  MEAL_STEP_MINUTES,
  compareMealWithWindow,
  formatWindowRangeLabel,
  getCurrentTimeText,
  shiftTimeText,
  type DietMeal,
} from '../diet';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  usePressScaleValue,
  useReduceMotion,
} from '../motion';
import { withAlpha, type ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type DietTimeModalProps = {
  meal: DietMeal;
  windowStart: string;
  initialTime?: string;
  onCancel: () => void;
  onSave: (time: string) => void;
  onClear: () => void;
};

export function DietTimeModal({
  meal,
  windowStart,
  initialTime,
  onCancel,
  onSave,
  onClear,
}: DietTimeModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [timeText, setTimeText] = useState(() => initialTime ?? getCurrentTimeText());
  const backdropOpacity = useAnimatedValue(0);
  const sheetOpacity = useAnimatedValue(0);
  const sheetTranslateY = useAnimatedValue(reduceMotion ? 0 : 24);
  const enteredRef = useRef(false);
  const reduceMotionRef = useRef(reduceMotion);
  const closingRef = useRef(false);
  const {
    scale: saveScale,
    onPressIn: handleSavePressIn,
    onPressOut: handleSavePressOut,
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

  const handleStepTime = (deltaMinutes: number) => {
    setTimeText((prev) => shiftTimeText(prev, deltaMinutes) ?? prev);
  };

  const handleSetNow = () => {
    setTimeText(getCurrentTimeText());
  };

  const mealLabel = DIET_MEAL_LABELS[meal];
  const status = compareMealWithWindow(timeText, windowStart);
  const statusInWindow = status === 'in';
  const windowLabel = formatWindowRangeLabel(windowStart);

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
            accessibilityLabel="关闭时间记录面板"
          />
          <Animated.View
            testID="diet-time-sheet"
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
            <View style={styles.headerRow}>
              <Text testID="diet-time-title" style={styles.title}>
                {initialTime ? `修改${mealLabel}时间` : `记录${mealLabel}`}
              </Text>
              <Pressable
                testID="diet-time-now"
                accessibilityRole="button"
                accessibilityLabel="设为现在"
                onPress={handleSetNow}
                style={({ pressed }) => [styles.nowButton, pressed && styles.controlPressed]}
              >
                <Text style={styles.nowText}>设为现在</Text>
              </Pressable>
            </View>

            <View style={styles.timeRow}>
              <Pressable
                testID="diet-time-minus"
                accessibilityRole="button"
                accessibilityLabel="时间减 15 分钟"
                onPress={() => handleStepTime(-MEAL_STEP_MINUTES)}
                style={({ pressed }) => [styles.stepButton, pressed && styles.controlPressed]}
              >
                <Text style={styles.stepText}>− 15 分钟</Text>
              </Pressable>
              <Text testID="diet-time-value" style={styles.timeValue} numberOfLines={1}>
                {timeText}
              </Text>
              <Pressable
                testID="diet-time-plus"
                accessibilityRole="button"
                accessibilityLabel="时间加 15 分钟"
                onPress={() => handleStepTime(MEAL_STEP_MINUTES)}
                style={({ pressed }) => [styles.stepButton, pressed && styles.controlPressed]}
              >
                <Text style={styles.stepText}>＋ 15 分钟</Text>
              </Pressable>
            </View>

            <View style={styles.statusRow}>
              <View
                testID="diet-time-status"
                style={[
                  styles.statusPill,
                  statusInWindow ? styles.statusIn : styles.statusOut,
                ]}
              >
                <Text style={[styles.statusText, statusInWindow ? styles.statusTextIn : styles.statusTextOut]}>
                  {statusInWindow ? '窗口内' : '窗口外'}
                </Text>
              </View>
              <Text testID="diet-time-window" style={styles.windowText}>
                窗口 {windowLabel}
              </Text>
            </View>

            <View style={styles.actions}>
              {initialTime ? (
                <Pressable
                  testID="diet-time-clear"
                  accessibilityRole="button"
                  onPress={() => closeWith(onClear)}
                  style={({ pressed }) => [styles.textButton, pressed && styles.controlPressed]}
                >
                  <Text style={styles.clearText}>清除</Text>
                </Pressable>
              ) : (
                <View />
              )}
              <View style={styles.rightActions}>
                <Pressable
                  testID="diet-time-cancel"
                  accessibilityRole="button"
                  onPress={handleCancel}
                  style={({ pressed }) => [styles.textButton, pressed && styles.controlPressed]}
                >
                  <Text style={styles.cancelText}>取消</Text>
                </Pressable>
                <Pressable
                  testID="diet-time-save"
                  accessibilityRole="button"
                  onPress={() => closeWith(() => onSave(timeText))}
                  onPressIn={handleSavePressIn}
                  onPressOut={handleSavePressOut}
                >
                  <Animated.View style={[styles.saveButton, { transform: [{ scale: saveScale }] }]}>
                    <Text style={styles.saveText}>保存</Text>
                  </Animated.View>
                </Pressable>
              </View>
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
    headerRow: {
      minHeight: 36,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    title: {
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    nowButton: {
      minHeight: 36,
      paddingHorizontal: 10,
      marginRight: -10,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    nowText: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '500',
      color: colors.accent,
    },
    controlPressed: {
      backgroundColor: colors.headerSurface,
    },
    timeRow: {
      marginTop: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    stepButton: {
      height: 40,
      paddingHorizontal: 10,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepText: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    timeValue: {
      flex: 1,
      textAlign: 'center',
      fontSize: 38,
      lineHeight: 46,
      fontWeight: '600',
      letterSpacing: 0.4,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    statusRow: {
      marginTop: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    statusPill: {
      height: 30,
      paddingHorizontal: 12,
      borderRadius: 15,
      borderWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    statusIn: {
      borderColor: colors.accent,
      backgroundColor: withAlpha(colors.accent, 0.14),
    },
    statusOut: {
      borderColor: colors.warning,
      backgroundColor: withAlpha(colors.warning, 0.14),
    },
    statusText: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: '500',
    },
    statusTextIn: {
      color: colors.accent,
    },
    statusTextOut: {
      color: colors.warning,
    },
    windowText: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    actions: {
      marginTop: 22,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    rightActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    textButton: {
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    clearText: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '500',
      color: colors.danger,
    },
    cancelText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    saveButton: {
      minHeight: 44,
      paddingHorizontal: 26,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
    saveText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: '600',
      color: colors.accentText,
    },
  });
}
