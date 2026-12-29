// 体重输入弹窗：校验并提交某一天的体重（斤），负责分层入场与快速退出动效、输入聚焦与错误反馈；不直接读写存储，由父组件按需挂载并在关闭后卸载。
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { TextInputInstance } from 'react-native';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  useFocusBorder,
  usePressScaleValue,
  useReduceMotion,
} from '../motion';
import { formatWeight, parseWeightInput } from '../records';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type WeightModalProps = {
  dateLabel: string;
  initialWeight?: number;
  onCancel: () => void;
  onSave: (weight: number) => void;
  onClear: () => void;
};

const WEIGHT_ERROR = '请输入 0.1 - 999.9 之间的体重，可保留一位小数';

export function WeightModal({ dateLabel, initialWeight, onCancel, onSave, onClear }: WeightModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const [text, setText] = useState(initialWeight === undefined ? '' : formatWeight(initialWeight));
  const [error, setError] = useState('');
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);
  const backdropOpacity = useAnimatedValue(0);
  const cardOpacity = useAnimatedValue(0);
  const cardScale = useAnimatedValue(reduceMotion ? 1 : 0.96);
  const errorAnim = useAnimatedValue(0);
  const enteredRef = useRef(false);
  const reduceMotionRef = useRef(reduceMotion);
  const closingRef = useRef(false);
  const { scale: saveScale, onPressIn: handleSavePressIn, onPressOut: handleSavePressOut } =
    usePressScaleValue(0.97, reduceMotion);
  const inputBorderColor = useFocusBorder(colors, focused, error !== '', reduceMotion);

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
      Animated.timing(cardOpacity, {
        toValue: 1,
        duration: reduced ? MOTION.enter : MOTION.modalIn,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ];
    if (!reduced) {
      animations.push(
        Animated.timing(cardScale, {
          toValue: 1,
          duration: MOTION.modalIn,
          easing: EASE_OUT,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      );
    }
    Animated.parallel(animations).start();
  }, [backdropOpacity, cardOpacity, cardScale]);

  useEffect(
    () => () => {
      backdropOpacity.stopAnimation();
      cardOpacity.stopAnimation();
      cardScale.stopAnimation();
      errorAnim.stopAnimation();
    },
    [backdropOpacity, cardOpacity, cardScale, errorAnim],
  );

  const closeWith = (action: () => void) => {
    if (closingRef.current) return;
    closingRef.current = true;
    inputRef.current?.blur();
    Keyboard.dismiss();
    const exitAnimations = [
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: MOTION.exit,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(cardOpacity, {
        toValue: 0,
        duration: MOTION.exit,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ];
    if (!reduceMotion) {
      exitAnimations.push(
        Animated.timing(cardScale, {
          toValue: 0.97,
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

  const handleSave = () => {
    const weight = parseWeightInput(text);
    if (weight === null) {
      setError(WEIGHT_ERROR);
      errorAnim.stopAnimation();
      errorAnim.setValue(0);
      if (reduceMotion) {
        errorAnim.setValue(1);
      } else {
        Animated.timing(errorAnim, {
          toValue: 1,
          duration: MOTION.errorIn,
          easing: EASE_OUT,
          useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
      }
      inputRef.current?.focus();
      return;
    }
    closeWith(() => onSave(weight));
  };

  return (
    <Modal visible transparent animationType="none" onRequestClose={handleCancel} statusBarTranslucent>
      <View style={styles.modalRoot}>
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]}
        />
        <KeyboardAvoidingView behavior="padding" style={styles.modalContent}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleCancel}
            accessibilityRole="button"
            accessibilityLabel="关闭弹窗"
          />
          <Animated.View
            role="dialog"
            aria-modal
            accessibilityViewIsModal
            style={[
              styles.card,
              { opacity: cardOpacity, transform: [{ scale: cardScale }] },
            ]}
          >
            <Text style={styles.title}>记录体重（斤）</Text>
            <Text style={styles.subtitle}>{dateLabel}</Text>
            <Animated.View style={[styles.inputFrame, { borderColor: inputBorderColor }]}>
              <TextInput
                ref={inputRef}
                testID="weight-input"
                style={styles.input}
                value={text}
                onChangeText={(value) => {
                  setText(value);
                  if (error) {
                    setError('');
                    errorAnim.setValue(0);
                  }
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                placeholder="例如 152.5"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                returnKeyType="done"
                onSubmitEditing={handleSave}
                maxLength={5}
                autoFocus
                selectTextOnFocus
                accessibilityLabel="体重（斤）"
              />
            </Animated.View>
            <View style={styles.errorSlot}>
              {error ? (
                <Animated.Text
                  testID="weight-error"
                  style={[styles.error, { opacity: errorAnim }]}
                  accessibilityLiveRegion="polite"
                >
                  {error}
                </Animated.Text>
              ) : null}
            </View>
            <View style={styles.actions}>
              {initialWeight !== undefined ? (
                <Pressable
                  testID="weight-clear"
                  accessibilityRole="button"
                  onPress={() => closeWith(onClear)}
                  style={({ pressed }) => [styles.textButton, pressed && styles.textButtonPressed]}
                >
                  <Text style={styles.clearText}>清除</Text>
                </Pressable>
              ) : (
                <View />
              )}
              <View style={styles.rightActions}>
                <Pressable
                  testID="weight-cancel"
                  accessibilityRole="button"
                  onPress={handleCancel}
                  style={({ pressed }) => [styles.textButton, pressed && styles.textButtonPressed]}
                >
                  <Text style={styles.cancelText}>取消</Text>
                </Pressable>
                <Pressable
                  testID="weight-save"
                  accessibilityRole="button"
                  onPress={handleSave}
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
        </KeyboardAvoidingView>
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
    modalContent: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 28,
    },
    card: {
      width: '100%',
      maxWidth: 320,
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: 20,
      backgroundColor: colors.surface,
    },
    title: {
      fontSize: 18,
      lineHeight: 24,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    subtitle: {
      marginTop: 4,
      fontSize: 13,
      color: colors.textMuted,
    },
    inputFrame: {
      marginTop: 16,
      height: 56,
      borderRadius: 12,
      borderWidth: 1,
      backgroundColor: colors.inputBackground,
    },
    input: {
      flex: 1,
      height: '100%',
      borderRadius: 11,
      backgroundColor: colors.inputBackground,
      paddingHorizontal: 14,
      paddingVertical: 0,
      fontSize: 24,
      fontWeight: '600',
      color: colors.textPrimary,
      textAlign: 'center',
      outlineStyle: 'solid',
      outlineWidth: 0,
      outlineColor: 'transparent',
    },
    errorSlot: {
      marginTop: 8,
      height: 18,
      justifyContent: 'center',
    },
    error: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.danger,
    },
    actions: {
      marginTop: 12,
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
    textButtonPressed: {
      backgroundColor: colors.headerSurface,
    },
    clearText: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.danger,
    },
    cancelText: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    saveButton: {
      minHeight: 44,
      paddingHorizontal: 20,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
    saveText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.accentText,
    },
  });
}
