// BMI 计算组件：输入身高（自动保存上次合法输入）与体重（斤），展示 BMI 结果与中国成人体型范围；可带入最近体重，主页最新体重更新时会覆盖手动输入，不修改打卡记录。
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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
  usePressScaleValue,
  useReduceMotion,
} from '../motion';
import { formatShortDate, formatWeight, parseWeightInput } from '../records';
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
  baseKey: string;
};

type BmiField = 'height' | 'weight';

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
      <Text style={styles.disclaimer}>参考中国成人 BMI 标准，仅作日常估算，不替代医学诊断</Text>
    </Animated.View>
  );
}

export function BmiCalculator({ latestWeight, onInputFocus }: BmiCalculatorProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const [heightInput, setHeightInput] = useState('');
  const [weightDraft, setWeightDraft] = useState<WeightDraft | null>(null);
  const [result, setResult] = useState<BmiResult | null>(null);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<BmiField | null>(null);
  const [focusedField, setFocusedField] = useState<BmiField | null>(null);
  const heightInputRef = useRef<TextInputInstance>(null);
  const weightInputRef = useRef<TextInputInstance>(null);
  const heightTouchedRef = useRef(false);
  const {
    scale: calcScale,
    onPressIn: handleCalcPressIn,
    onPressOut: handleCalcPressOut,
  } = usePressScaleValue(0.97, reduceMotion);
  const heightBorder = useFocusBorder(
    colors,
    focusedField === 'height',
    errorField === 'height',
    reduceMotion,
  );
  const weightBorder = useFocusBorder(
    colors,
    focusedField === 'weight',
    errorField === 'weight',
    reduceMotion,
  );

  const baseKey = latestWeightKey(latestWeight);
  const { input: weightInput, edited: weightEdited } = resolveWeightInput(latestWeight, weightDraft);
  const visibleResult = result && result.baseKey === baseKey ? result : null;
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

  // 主页最新体重发生变化（如跨天录入新体重）时，丢弃手动修改与旧计算结果
  useEffect(() => {
    if (previousBaseKeyRef.current === baseKey) return;
    previousBaseKeyRef.current = baseKey;
    setWeightDraft(null);
    setResult(null);
    setError('');
    setErrorField(null);
  }, [baseKey]);

  const notifyFocus = (input: TextInputInstance | null) => {
    if (input) onInputFocus?.(input);
  };

  const clearFeedback = () => {
    setResult(null);
    if (error) setError('');
    if (errorField) setErrorField(null);
  };

  const handleHeightChange = (value: string) => {
    heightTouchedRef.current = true;
    setHeightInput(value);
    clearFeedback();
    void saveBmiHeight(value);
  };

  const handleWeightChange = (value: string) => {
    setWeightDraft({ text: value, baseKey });
    clearFeedback();
  };

  const handleCalculate = () => {
    const height = parseHeightInput(heightInput);
    if (height === null) {
      setResult(null);
      setError('请输入 50 - 250 cm 之间的身高，可保留一位小数');
      setErrorField('height');
      heightInputRef.current?.focus();
      return;
    }
    const weight = parseWeightInput(weightInput);
    if (weight === null) {
      setResult(null);
      setError('请输入 0.1 - 999.9 斤之间的体重，可保留一位小数');
      setErrorField('weight');
      weightInputRef.current?.focus();
      return;
    }
    const bmi = calculateBmi(height, weight);
    setError('');
    setErrorField(null);
    setResult({ bmi, category: classifyBmi(bmi), baseKey });
    heightInputRef.current?.blur();
    weightInputRef.current?.blur();
    Keyboard.dismiss();
  };

  let weightHelper = '暂无历史体重，可手动输入';
  if (weightEdited) {
    weightHelper = '已手动修改，主页更新体重后会自动同步';
  } else if (latestWeight) {
    weightHelper = `已带入 ${formatShortDate(latestWeight.dateKey)} 的最新体重 ${formatWeight(latestWeight.weight)} 斤`;
  }

  return (
    <View testID="bmi-card" style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.title}>BMI 计算</Text>
        <Text style={styles.subtitle}>输入身高与体重，按中国成人标准估算体型范围</Text>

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
                notifyFocus(heightInputRef.current);
              }}
              onBlur={() => setFocusedField((prev) => (prev === 'height' ? null : prev))}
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
                notifyFocus(weightInputRef.current);
              }}
              onBlur={() => setFocusedField((prev) => (prev === 'weight' ? null : prev))}
              placeholder="例如 152.5"
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              returnKeyType="done"
              onSubmitEditing={handleCalculate}
              maxLength={5}
              accessibilityLabel="体重（斤）"
            />
          </Animated.View>
          <Text testID="bmi-weight-helper" style={styles.helper}>
            {weightHelper}
          </Text>
        </View>

        <View style={styles.errorSlot}>
          {error ? (
            <Text testID="bmi-error" style={styles.error} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
        </View>

        <Pressable
          testID="bmi-calculate"
          accessibilityRole="button"
          onPress={handleCalculate}
          onPressIn={handleCalcPressIn}
          onPressOut={handleCalcPressOut}
        >
          <Animated.View style={[styles.calcButton, { transform: [{ scale: calcScale }] }]}>
            <Text style={styles.calcButtonText}>计算 BMI</Text>
          </Animated.View>
        </Pressable>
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
      color: colors.textPrimary,
    },
    subtitle: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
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
    helper: {
      marginTop: 8,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    errorSlot: {
      marginTop: 8,
      height: 20,
      justifyContent: 'center',
    },
    error: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.danger,
    },
    calcButton: {
      height: 48,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
    calcButtonText: {
      fontSize: 15,
      fontWeight: '500',
      color: colors.accentText,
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
    disclaimer: {
      marginTop: 12,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
  });
}
