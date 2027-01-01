// BMI 计算组件：输入身高（自动保存上次合法输入）与体重（斤）后实时展示 BMI 结果与中国成人体型范围，无需点击计算；自动带入全部记录中的最新体重，主页最新体重更新时会覆盖手动输入，不修改打卡记录。
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputInstance } from 'react-native';
import {
  BMI_CATEGORY_LABELS,
  BMI_RANGES,
  type BmiCategory,
  type LatestWeight,
  type WeightDraft,
  calculateBmi,
  classifyBmi,
  formatBmi,
  latestWeightKey,
  parseHeightInput,
  resolveWeightInput,
} from '../bmi';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  useFocusBorder,
  useReduceMotion,
} from '../motion';
import { parseWeightInput } from '../records';
import { loadBmiHeight, saveBmiHeight } from '../storage';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type BmiCalculatorProps = {
  latestWeight?: LatestWeight;
  onInputFocus?: (input: TextInputInstance) => void;
};

type BmiResult = {
  bmi: number;
  category: BmiCategory;
};

type BmiField = 'height' | 'weight';

type FieldBlurState = Record<BmiField, boolean>;

type BmiStyles = ReturnType<typeof createStyles>;

function categoryColorOf(category: BmiCategory, colors: ThemeColors): string {
  if (category === 'obese') return colors.danger;
  if (category === 'normal') return colors.textPrimary;
  return colors.warning;
}

function BmiResultCard({
  result,
  reduceMotion,
  colors,
  styles,
}: {
  result: BmiResult;
  reduceMotion: boolean;
  colors: ThemeColors;
  styles: BmiStyles;
}) {
  const progress = useAnimatedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    progress.stopAnimation();
    Animated.timing(progress, {
      toValue: 1,
      duration: MOTION.enter,
      easing: EASE_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
    return () => progress.stopAnimation();
  }, [progress, reduceMotion]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: reduceMotion ? [0, 0] : [6, 0],
  });
  const categoryColor = categoryColorOf(result.category, colors);

  return (
    <Animated.View
      testID="bmi-result"
      accessibilityLiveRegion="polite"
      style={[styles.card, { opacity: progress, transform: [{ translateY }] }]}
    >
      <View style={styles.resultHeader}>
        <Text style={styles.resultCaption}>计算结果</Text>
        <Text testID="bmi-category" style={[styles.resultCategory, { color: categoryColor }]}>
          {BMI_CATEGORY_LABELS[result.category]}
        </Text>
      </View>
      <View style={styles.resultMain}>
        <Text testID="bmi-value" style={styles.resultValue}>
          {formatBmi(result.bmi)}
        </Text>
        <Text style={styles.resultUnit}>BMI</Text>
      </View>
      <Text style={styles.formula}>BMI = 体重 (kg) ÷ 身高 (m)²（1 斤 = 0.5 kg）</Text>

      <View style={styles.ranges}>
        {BMI_RANGES.map((item) => {
          const active = item.category === result.category;
          return (
            <View
              key={item.category}
              testID={`bmi-range-${item.category}`}
              style={[styles.rangeRow, active && styles.rangeRowActive]}
            >
              <View style={styles.rangeLeft}>
                <View style={[styles.rangeMark, active && styles.rangeMarkActive]} />
                <Text style={[styles.rangeLabel, active && styles.rangeLabelActive]}>
                  {BMI_CATEGORY_LABELS[item.category]}
                </Text>
              </View>
              <Text style={[styles.rangeValue, active && styles.rangeValueActive]}>
                {item.range}
              </Text>
            </View>
          );
        })}
      </View>
    </Animated.View>
  );
}

export function BmiCalculator({ latestWeight, onInputFocus }: BmiCalculatorProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const [heightInput, setHeightInput] = useState('');
  const [weightDraft, setWeightDraft] = useState<WeightDraft | null>(null);
  const [focusedField, setFocusedField] = useState<BmiField | null>(null);
  const [blurredFields, setBlurredFields] = useState<FieldBlurState>({
    height: false,
    weight: false,
  });
  const heightInputRef = useRef<TextInputInstance>(null);
  const weightInputRef = useRef<TextInputInstance>(null);
  const heightTouchedRef = useRef(false);

  const baseKey = latestWeightKey(latestWeight);
  const { input: weightInput } = resolveWeightInput(latestWeight, weightDraft);
  const height = parseHeightInput(heightInput);
  const weight = parseWeightInput(weightInput);
  // 输入过程中间值不立即报错，失焦后仍非法才提示并标红
  const heightInvalid = heightInput.trim() !== '' && height === null;
  const weightInvalid = weightInput.trim() !== '' && weight === null;
  const heightError = blurredFields.height && heightInvalid;
  const weightError = blurredFields.weight && weightInvalid;
  const error = heightError
    ? '请输入 50 - 250 cm 之间的身高，可保留一位小数'
    : weightError
      ? '请输入 0.1 - 999.9 斤之间的体重，可保留一位小数'
      : '';
  const bmi = height !== null && weight !== null ? calculateBmi(height, weight) : null;
  const visibleResult: BmiResult | null =
    bmi !== null ? { bmi, category: classifyBmi(bmi) } : null;
  const heightBorder = useFocusBorder(colors, focusedField === 'height', heightError, reduceMotion);
  const weightBorder = useFocusBorder(colors, focusedField === 'weight', weightError, reduceMotion);
  const previousBaseKeyRef = useRef(baseKey);

  useEffect(() => {
    let cancelled = false;
    loadBmiHeight().then((stored) => {
      if (cancelled || heightTouchedRef.current || !stored) return;
      setHeightInput(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 主页最新体重发生变化（如跨天录入新体重）时，丢弃手动修改并自动按最新体重重算
  useEffect(() => {
    if (previousBaseKeyRef.current === baseKey) return;
    previousBaseKeyRef.current = baseKey;
    setWeightDraft(null);
  }, [baseKey]);

  const notifyFocus = (input: TextInputInstance | null) => {
    if (input) onInputFocus?.(input);
  };

  const handleHeightChange = (value: string) => {
    heightTouchedRef.current = true;
    setHeightInput(value);
    void saveBmiHeight(value);
  };

  const handleWeightChange = (value: string) => {
    setWeightDraft({ text: value, baseKey });
  };

  const dismissKeyboard = () => {
    weightInputRef.current?.blur();
    Keyboard.dismiss();
  };

  return (
    <View testID="bmi-card" style={styles.root}>
      <View style={styles.card}>
        <Text testID="bmi-title" style={styles.title}>BMI 计算</Text>

        <View style={styles.field}>
          <Text style={styles.label}>身高（cm）</Text>
          <Animated.View style={[styles.inputFrame, { borderColor: heightBorder }]}>
            <TextInput
              ref={heightInputRef}
              testID="bmi-height-input"
              style={styles.input}
              value={heightInput}
              onChangeText={handleHeightChange}
              onFocus={() => {
                setFocusedField('height');
                setBlurredFields((prev) => (prev.height ? { ...prev, height: false } : prev));
                notifyFocus(heightInputRef.current);
              }}
              onBlur={() => {
                setFocusedField((prev) => (prev === 'height' ? null : prev));
                setBlurredFields((prev) => (prev.height ? prev : { ...prev, height: true }));
              }}
              onSubmitEditing={() => weightInputRef.current?.focus()}
              placeholder="例如 175"
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              returnKeyType="next"
              maxLength={5}
              accessibilityLabel="身高（cm）"
            />
          </Animated.View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>体重（斤）</Text>
          <Animated.View style={[styles.inputFrame, { borderColor: weightBorder }]}>
            <TextInput
              ref={weightInputRef}
              testID="bmi-weight-input"
              style={styles.input}
              value={weightInput}
              onChangeText={handleWeightChange}
              onFocus={() => {
                setFocusedField('weight');
                setBlurredFields((prev) => (prev.weight ? { ...prev, weight: false } : prev));
                notifyFocus(weightInputRef.current);
              }}
              onBlur={() => {
                setFocusedField((prev) => (prev === 'weight' ? null : prev));
                setBlurredFields((prev) => (prev.weight ? prev : { ...prev, weight: true }));
              }}
              placeholder="例如 152.5"
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              returnKeyType="done"
              onSubmitEditing={dismissKeyboard}
              maxLength={5}
              accessibilityLabel="体重（斤）"
            />
          </Animated.View>
        </View>

        {error ? (
          <Text testID="bmi-error" style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
      </View>

      {visibleResult ? (
        <BmiResultCard
          result={visibleResult}
          reduceMotion={reduceMotion}
          colors={colors}
          styles={styles}
        />
      ) : null}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      gap: 16,
    },
    card: {
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      paddingHorizontal: 20,
      paddingVertical: 20,
      backgroundColor: colors.surface,
    },
    title: {
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '600',
      textAlign: 'center',
      color: colors.textPrimary,
    },
    field: {
      marginTop: 16,
    },
    label: {
      marginBottom: 8,
      fontSize: 13,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    inputFrame: {
      height: 48,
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
      fontSize: 17,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
      outlineStyle: 'solid',
      outlineWidth: 0,
      outlineColor: 'transparent',
    },
    error: {
      marginTop: 8,
      fontSize: 12,
      lineHeight: 18,
      color: colors.danger,
    },
    resultHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    resultCaption: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textMuted,
    },
    resultCategory: {
      fontSize: 16,
      fontWeight: '600',
    },
    resultMain: {
      marginTop: 8,
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 8,
    },
    resultValue: {
      fontSize: 40,
      lineHeight: 48,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    resultUnit: {
      marginBottom: 8,
      fontSize: 14,
      fontWeight: '500',
      color: colors.textMuted,
    },
    formula: {
      marginTop: 8,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    ranges: {
      marginTop: 16,
      borderRadius: 12,
      backgroundColor: colors.inputBackground,
      paddingVertical: 4,
    },
    rangeRow: {
      height: 36,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 8,
      borderRadius: 8,
    },
    rangeRowActive: {
      backgroundColor: colors.headerSurface,
    },
    rangeLeft: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    rangeMark: {
      width: 3,
      height: 16,
      borderRadius: 2,
      marginRight: 8,
      backgroundColor: 'transparent',
    },
    rangeMarkActive: {
      backgroundColor: colors.accent,
    },
    rangeLabel: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textMuted,
    },
    rangeLabelActive: {
      color: colors.textPrimary,
      fontWeight: '600',
    },
    rangeValue: {
      fontSize: 13,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    rangeValueActive: {
      color: colors.textPrimary,
      fontWeight: '600',
    },
  });
}
