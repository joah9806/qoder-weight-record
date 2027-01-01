// 每日营养素计算组件：自动读取今日体重（斤→kg），按每公斤目标克数实时计算蛋白质、碳水与脂肪摄入量并换算为常见食物份数，自动保存上次合法目标输入；不修改打卡记录。
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Animated, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputInstance } from 'react-native';
import {
  DEFAULT_MACRO_RATES,
  MACRO_KEYS,
  MACRO_LABELS,
  type MacroKey,
  type MacroRates,
  calculateDailyMacros,
  formatEquivalentBasis,
  formatFoodEquivalent,
  formatGrams,
  formatKg,
  formatPerKg,
  jinToKg,
  parsePerKgInput,
} from '../macros';
import { useFocusBorder, useReduceMotion } from '../motion';
import { formatShortDate, formatWeight } from '../records';
import { loadMacroRates, saveMacroRate } from '../storage';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type MacroCalculatorProps = {
  today: string;
  todayWeight?: number;
  onInputFocus?: (input: TextInputInstance) => void;
};

type MacroStyles = ReturnType<typeof createStyles>;

type RateFieldProps = {
  macroKey: MacroKey;
  label: string;
  value: string;
  invalid: boolean;
  reduceMotion: boolean;
  colors: ThemeColors;
  styles: MacroStyles;
  inputRef: RefObject<TextInputInstance | null>;
  onChangeText: (value: string) => void;
  onInputFocus?: (input: TextInputInstance) => void;
};

const INITIAL_RATE_TEXTS: Record<MacroKey, string> = {
  protein: String(DEFAULT_MACRO_RATES.protein),
  carbs: String(DEFAULT_MACRO_RATES.carbs),
  fat: String(DEFAULT_MACRO_RATES.fat),
};

function resolveRates(texts: Record<MacroKey, string>): MacroRates | null {
  const protein = parsePerKgInput(texts.protein);
  const carbs = parsePerKgInput(texts.carbs);
  const fat = parsePerKgInput(texts.fat);
  if (protein === null || carbs === null || fat === null) return null;
  return { protein, carbs, fat };
}

function RateField({
  macroKey,
  label,
  value,
  invalid,
  reduceMotion,
  colors,
  styles,
  inputRef,
  onChangeText,
  onInputFocus,
}: RateFieldProps) {
  const [focused, setFocused] = useState(false);
  const borderColor = useFocusBorder(colors, focused, invalid, reduceMotion);

  return (
    <View style={styles.rateField}>
      <Text style={styles.rateLabel}>{label}</Text>
      <Animated.View style={[styles.rateInputFrame, { borderColor }]}>
        <TextInput
          ref={inputRef}
          testID={`macro-${macroKey}-input`}
          style={styles.rateInput}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => {
            setFocused(true);
            const input = inputRef.current;
            if (input) onInputFocus?.(input);
          }}
          onBlur={() => setFocused(false)}
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          keyboardType="decimal-pad"
          maxLength={5}
          accessibilityLabel={`${label}每公斤克数`}
        />
      </Animated.View>
    </View>
  );
}

export function MacroCalculator({ today, todayWeight, onInputFocus }: MacroCalculatorProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const [rateTexts, setRateTexts] = useState<Record<MacroKey, string>>(INITIAL_RATE_TEXTS);
  const proteinInputRef = useRef<TextInputInstance>(null);
  const carbsInputRef = useRef<TextInputInstance>(null);
  const fatInputRef = useRef<TextInputInstance>(null);
  const touchedRef = useRef<Record<MacroKey, boolean>>({
    protein: false,
    carbs: false,
    fat: false,
  });
  const inputRefs: Record<MacroKey, RefObject<TextInputInstance | null>> = {
    protein: proteinInputRef,
    carbs: carbsInputRef,
    fat: fatInputRef,
  };

  useEffect(() => {
    let cancelled = false;
    loadMacroRates().then((stored) => {
      if (cancelled) return;
      setRateTexts((prev) => {
        let next = prev;
        for (const key of MACRO_KEYS) {
          const storedValue = stored[key];
          if (!touchedRef.current[key] && storedValue !== undefined && prev[key] !== storedValue) {
            if (next === prev) next = { ...prev };
            next[key] = storedValue;
          }
        }
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const rates = resolveRates(rateTexts);
  const weightKg = todayWeight === undefined ? undefined : jinToKg(todayWeight);
  const macros =
    weightKg !== undefined && rates !== null ? calculateDailyMacros(weightKg, rates) : null;

  const handleRateChange = (key: MacroKey, value: string) => {
    touchedRef.current[key] = true;
    setRateTexts((prev) => ({ ...prev, [key]: value }));
    void saveMacroRate(key, value);
  };

  return (
    <View testID="macro-card" style={styles.card}>
      <Text testID="macro-title" style={styles.title}>每日营养素</Text>

      {todayWeight !== undefined && weightKg !== undefined ? (
        <View testID="macro-today-weight" style={styles.weightBox}>
          <View>
            <Text style={styles.weightCaption}>今日体重（{formatShortDate(today)}）</Text>
            <Text style={styles.weightValue}>{formatWeight(todayWeight)} 斤</Text>
          </View>
          <Text style={styles.weightKg}>{formatKg(weightKg)} kg</Text>
        </View>
      ) : (
        <View testID="macro-weight-missing" style={styles.missingBox}>
          <Text style={styles.missingTitle}>今日尚未记录体重</Text>
          <Text style={styles.missingText}>先在主页记录今日体重，保存后自动带入并计算</Text>
        </View>
      )}

      <View style={styles.rateHeader}>
        <Text style={styles.sectionLabel}>每公斤体重目标</Text>
        <Text style={styles.sectionUnit}>g / kg</Text>
      </View>
      <View style={styles.rateRow}>
        {MACRO_KEYS.map((key) => (
          <RateField
            key={key}
            macroKey={key}
            label={MACRO_LABELS[key]}
            value={rateTexts[key]}
            invalid={parsePerKgInput(rateTexts[key]) === null}
            reduceMotion={reduceMotion}
            colors={colors}
            styles={styles}
            inputRef={inputRefs[key]}
            onChangeText={(value) => handleRateChange(key, value)}
            onInputFocus={onInputFocus}
          />
        ))}
      </View>

      {rates === null ? (
        <Text testID="macro-error" style={styles.error} accessibilityLiveRegion="polite">
          请输入 0 - 20 之间的每公斤克数，可保留两位小数
        </Text>
      ) : null}

      {macros && rates ? (
        <View testID="macro-result" style={styles.resultBox} accessibilityLiveRegion="polite">
          <Text style={styles.resultCaption}>今日建议摄入</Text>
          {MACRO_KEYS.map((key) => (
            <View key={key} testID={`macro-${key}`} style={styles.macroRow}>
              <View style={styles.macroLeft}>
                <View style={styles.macroHeader}>
                  <Text style={styles.macroLabel}>{MACRO_LABELS[key]}</Text>
                  <Text style={styles.macroRate}>每公斤 {formatPerKg(rates[key])} g</Text>
                </View>
                <Text testID={`macro-${key}-equivalent`} style={styles.macroEquivalent}>
                  {formatFoodEquivalent(macros[key], key)}
                  <Text style={styles.macroEquivalentBasis}>（{formatEquivalentBasis(key)}）</Text>
                </Text>
              </View>
              <Text style={styles.macroGrams}>
                {formatGrams(macros[key])}
                <Text style={styles.macroUnit}> g</Text>
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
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
    weightBox: {
      marginTop: 16,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.inputBackground,
    },
    weightCaption: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    weightValue: {
      marginTop: 2,
      fontSize: 16,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    weightKg: {
      fontSize: 20,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    missingBox: {
      marginTop: 16,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: colors.inputBackground,
    },
    missingTitle: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.warning,
    },
    missingText: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    rateHeader: {
      marginTop: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionLabel: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    sectionUnit: {
      fontSize: 12,
      color: colors.textMuted,
    },
    rateRow: {
      marginTop: 8,
      flexDirection: 'row',
      gap: 8,
    },
    rateField: {
      flex: 1,
    },
    rateLabel: {
      marginBottom: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    rateInputFrame: {
      height: 48,
      borderRadius: 10,
      borderWidth: 1,
      backgroundColor: colors.inputBackground,
    },
    rateInput: {
      flex: 1,
      height: '100%',
      borderRadius: 9,
      backgroundColor: colors.inputBackground,
      paddingHorizontal: 4,
      paddingVertical: 0,
      fontSize: 17,
      fontWeight: '600',
      color: colors.textPrimary,
      textAlign: 'center',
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
    resultBox: {
      marginTop: 16,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: colors.inputBackground,
    },
    resultCaption: {
      marginBottom: 4,
      fontSize: 12,
      lineHeight: 18,
      fontWeight: '500',
      color: colors.textMuted,
    },
    macroRow: {
      minHeight: 52,
      paddingVertical: 6,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    macroLeft: {
      flex: 1,
      flexShrink: 1,
    },
    macroHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
    },
    macroLabel: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.textPrimary,
    },
    macroRate: {
      fontSize: 12,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    macroEquivalent: {
      marginTop: 3,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '500',
      color: colors.accent,
      fontVariant: ['tabular-nums'],
    },
    macroEquivalentBasis: {
      fontWeight: '400',
      color: colors.textMuted,
    },
    macroGrams: {
      fontSize: 20,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    macroUnit: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.textMuted,
    },
  });
}
