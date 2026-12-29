// BMI 计算组件：输入身高与体重（斤），展示 BMI 结果与中国成人体型范围；可带入最近体重，不修改打卡记录。
import { useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputInstance } from 'react-native';
import {
  BMI_CATEGORY_LABELS,
  BMI_RANGES,
  type BmiCategory,
  calculateBmi,
  classifyBmi,
  formatBmi,
  parseHeightInput,
} from '../bmi';
import { formatShortDate, formatWeight, parseWeightInput } from '../records';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

export type LatestWeight = {
  weight: number;
  dateKey: string;
};

type BmiCalculatorProps = {
  latestWeight?: LatestWeight;
  onInputFocus?: (input: TextInputInstance) => void;
};

type BmiResult = {
  bmi: number;
  category: BmiCategory;
};

export function BmiCalculator({ latestWeight, onInputFocus }: BmiCalculatorProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [heightInput, setHeightInput] = useState('');
  const [weightDraft, setWeightDraft] = useState<string | null>(null);
  const [result, setResult] = useState<BmiResult | null>(null);
  const [error, setError] = useState('');
  const heightInputRef = useRef<TextInputInstance>(null);
  const weightInputRef = useRef<TextInputInstance>(null);

  const notifyFocus = (input: TextInputInstance | null) => {
    if (input) onInputFocus?.(input);
  };

  const weightEdited = weightDraft !== null;
  const weightInput = weightDraft ?? (latestWeight ? formatWeight(latestWeight.weight) : '');

  const clearFeedback = () => {
    setResult(null);
    if (error) setError('');
  };

  const handleHeightChange = (value: string) => {
    setHeightInput(value);
    clearFeedback();
  };

  const handleWeightChange = (value: string) => {
    setWeightDraft(value);
    clearFeedback();
  };

  const handleCalculate = () => {
    const height = parseHeightInput(heightInput);
    if (height === null) {
      setResult(null);
      setError('请输入 50 - 250 cm 之间的身高，可保留一位小数');
      return;
    }
    const weight = parseWeightInput(weightInput);
    if (weight === null) {
      setResult(null);
      setError('请输入 0.1 - 999.9 斤之间的体重，可保留一位小数');
      return;
    }
    const bmi = calculateBmi(height, weight);
    setError('');
    setResult({ bmi, category: classifyBmi(bmi) });
    Keyboard.dismiss();
  };

  let weightHelper = '暂无历史体重，可手动输入';
  if (weightEdited) {
    weightHelper = '已手动修改，不会自动替换';
  } else if (latestWeight) {
    weightHelper = `已带入 ${formatShortDate(latestWeight.dateKey)} 的最新体重 ${formatWeight(latestWeight.weight)} 斤`;
  }

  const categoryColors: Record<BmiCategory, string> = {
    underweight: colors.warning,
    normal: colors.accent,
    overweight: colors.warning,
    obese: colors.danger,
  };
  const categoryColor = result ? categoryColors[result.category] : colors.textPrimary;

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.title}>BMI 计算</Text>
        <Text style={styles.subtitle}>输入身高与体重，按中国成人标准估算体型范围</Text>

        <View style={styles.field}>
          <Text style={styles.label}>身高（cm）</Text>
          <TextInput
            ref={heightInputRef}
            testID="bmi-height-input"
            style={styles.input}
            value={heightInput}
            onChangeText={handleHeightChange}
            onFocus={() => notifyFocus(heightInputRef.current)}
            placeholder="例如 175"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            returnKeyType="next"
            maxLength={5}
            accessibilityLabel="身高（cm）"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>体重（斤）</Text>
          <TextInput
            ref={weightInputRef}
            testID="bmi-weight-input"
            style={styles.input}
            value={weightInput}
            onChangeText={handleWeightChange}
            onFocus={() => notifyFocus(weightInputRef.current)}
            placeholder="例如 152.5"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            returnKeyType="done"
            onSubmitEditing={handleCalculate}
            maxLength={5}
            accessibilityLabel="体重（斤）"
          />
          <Text testID="bmi-weight-helper" style={styles.helper}>
            {weightHelper}
          </Text>
        </View>

        {error ? (
          <Text testID="bmi-error" style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

        <Pressable
          testID="bmi-calculate"
          accessibilityRole="button"
          onPress={handleCalculate}
          style={({ pressed }) => [styles.calcButton, pressed && styles.pressed]}
        >
          <Text style={styles.calcButtonText}>计算 BMI</Text>
        </Pressable>
      </View>

      {result ? (
        <View
          testID="bmi-result"
          style={styles.card}
          accessibilityLiveRegion="polite"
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
                  <Text
                    style={[
                      styles.rangeLabel,
                      active && { color: categoryColor, fontWeight: '700' },
                    ]}
                  >
                    {BMI_CATEGORY_LABELS[item.category]}
                  </Text>
                  <Text style={[styles.rangeValue, active && styles.rangeValueActive]}>
                    {item.range}
                  </Text>
                </View>
              );
            })}
          </View>
          <Text style={styles.disclaimer}>参考中国成人 BMI 标准，仅作日常估算，不替代医学诊断。</Text>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      gap: 10,
    },
    card: {
      borderRadius: 14,
      paddingHorizontal: 18,
      paddingVertical: 18,
      backgroundColor: colors.surface,
    },
    title: {
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '700',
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
    input: {
      height: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      paddingHorizontal: 14,
      fontSize: 18,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    helper: {
      marginTop: 7,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
    },
    error: {
      marginTop: 12,
      fontSize: 12,
      lineHeight: 17,
      color: colors.danger,
    },
    calcButton: {
      marginTop: 18,
      height: 48,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
    calcButtonText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.accentText,
    },
    pressed: {
      opacity: 0.75,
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
      fontWeight: '700',
    },
    resultMain: {
      marginTop: 8,
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 8,
    },
    resultValue: {
      fontSize: 46,
      lineHeight: 52,
      fontWeight: '700',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    resultUnit: {
      marginBottom: 7,
      fontSize: 14,
      fontWeight: '600',
      color: colors.textMuted,
    },
    formula: {
      marginTop: 6,
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
    },
    ranges: {
      marginTop: 14,
      borderRadius: 10,
      backgroundColor: colors.inputBackground,
      paddingVertical: 4,
    },
    rangeRow: {
      height: 34,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      borderRadius: 8,
    },
    rangeRowActive: {
      backgroundColor: colors.headerSurface,
    },
    rangeLabel: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textMuted,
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
      fontSize: 11,
      lineHeight: 16,
      color: colors.textMuted,
    },
  });
}
