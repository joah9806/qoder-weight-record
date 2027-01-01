// 日期范围设置面板：主页与饮食概览共用，以底部弹出面板统一提供快捷范围、最近天数调整与自定义起止日期日历；只提交选择，不读写存储。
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RECENT_DAYS } from '../config';
import {
  MAX_RECENT_DAYS,
  MIN_CUSTOM_DATE,
  MIN_RECENT_DAYS,
  RANGE_PRESETS,
  buildCalendarCells,
  createDateRangeDraft,
  isValidCustomRange,
  parseDateKey,
  parseRecentDays,
  shiftCalendarMonth,
  type CalendarMonth,
  type DateRangeSelection,
} from '../dateRange';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  useFocusBorder,
  usePressScaleValue,
  useReduceMotion,
} from '../motion';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type DateRangeModalProps = {
  selection: DateRangeSelection;
  today: string;
  earliestAllDate?: string;
  testIDPrefix?: string;
  onCancel: () => void;
  onApply: (selection: DateRangeSelection) => void;
};

type PickerTarget = 'start' | 'end';
type RangeStyles = ReturnType<typeof createStyles>;

type PresetButtonProps = {
  testId: string;
  label: string;
  selected: boolean;
  reduceMotion: boolean;
  styles: RangeStyles;
  onPress: () => void;
};

const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'];

function PresetButton({
  testId,
  label,
  selected,
  reduceMotion,
  styles,
  onPress,
}: PresetButtonProps) {
  const { scale, onPressIn, onPressOut } = usePressScaleValue(0.97, reduceMotion);

  return (
    <Pressable
      testID={testId}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      aria-selected={selected}
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={styles.presetButton}
    >
      <Animated.View
        style={[
          styles.presetInner,
          selected && styles.presetInnerSelected,
          { transform: [{ scale }] },
        ]}
      >
        <Text style={[styles.presetText, selected && styles.presetTextSelected]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

function formatCalendarLabel(dateKey: string): string {
  const parts = parseDateKey(dateKey);
  return parts ? `${parts.year}年${parts.month}月${parts.day}日` : dateKey;
}

export function DateRangeModal({
  selection,
  today,
  earliestAllDate,
  testIDPrefix = 'range',
  onCancel,
  onApply,
}: DateRangeModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [initialDraft] = useState(() => createDateRangeDraft(selection, today, earliestAllDate));
  const testId = (suffix: string) => `${testIDPrefix}-${suffix}`;
  const [mode, setMode] = useState<DateRangeSelection['mode']>(initialDraft.mode);
  const [daysText, setDaysText] = useState(initialDraft.daysText);
  const [startDate, setStartDate] = useState(initialDraft.startDate);
  const [endDate, setEndDate] = useState(initialDraft.endDate);
  const [focused, setFocused] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<CalendarMonth>(() => {
    const parts = parseDateKey(today);
    return { year: parts?.year ?? 2026, month: parts?.month ?? 1 };
  });
  const daysInputRef = useRef<TextInputInstance>(null);
  const backdropOpacity = useAnimatedValue(0);
  const sheetOpacity = useAnimatedValue(0);
  const sheetTranslateY = useAnimatedValue(reduceMotion ? 0 : 24);
  const enteredRef = useRef(false);
  const reduceMotionRef = useRef(reduceMotion);
  const closingRef = useRef(false);
  const {
    scale: applyScale,
    onPressIn: handleApplyPressIn,
    onPressOut: handleApplyPressOut,
  } = usePressScaleValue(0.97, reduceMotion);

  const daysValue = parseRecentDays(daysText);
  const activePresetKey =
    mode === 'recent' && daysValue !== null
      ? (RANGE_PRESETS.find((preset) => preset.days === daysValue)?.key ?? null)
      : null;
  const customValid =
    mode !== 'custom' || isValidCustomRange(startDate, endDate, today);
  const errorMessage =
    mode === 'recent' && daysValue === null
      ? '请输入 1 - 365 之间的天数'
      : !customValid
        ? '请选择有效的起止日期'
        : '';
  const daysInvalid = mode === 'recent' && daysValue === null;
  const daysBorderActive = focused || (mode === 'recent' && activePresetKey === null);
  const daysBorderColor = useFocusBorder(colors, daysBorderActive, daysInvalid, reduceMotion);

  const numericDays = Number(daysText);
  const stepBase =
    daysValue ??
    (daysText !== '' && Number.isFinite(numericDays)
      ? Math.min(MAX_RECENT_DAYS, Math.max(MIN_RECENT_DAYS, Math.trunc(numericDays)))
      : RECENT_DAYS);
  const canStepDown = stepBase > MIN_RECENT_DAYS;
  const canStepUp = stepBase < MAX_RECENT_DAYS;

  const todayMonthIndex = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  const minMonthIndex = Number(MIN_CUSTOM_DATE.slice(0, 4)) * 12 + Number(MIN_CUSTOM_DATE.slice(5, 7)) - 1;
  const calendarMonthIndex = calendarMonth.year * 12 + calendarMonth.month - 1;
  const canPrevMonth = calendarMonthIndex > minMonthIndex;
  const canNextMonth = calendarMonthIndex < todayMonthIndex;
  const calendarCells = useMemo(
    () => (pickerTarget ? buildCalendarCells(calendarMonth.year, calendarMonth.month) : []),
    [calendarMonth, pickerTarget],
  );
  const selectedDate = pickerTarget === 'start' ? startDate : endDate;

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
    daysInputRef.current?.blur();
    Keyboard.dismiss();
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

  const handleRequestClose = () => {
    if (pickerTarget) {
      setPickerTarget(null);
      return;
    }
    handleCancel();
  };

  const selectPreset = (days: number) => {
    setMode('recent');
    setDaysText(String(days));
  };

  const handleDaysChange = (value: string) => {
    setDaysText(value.replace(/[^0-9]/g, '').slice(0, 3));
    setMode('recent');
  };

  const stepDays = (delta: number) => {
    const next = Math.min(MAX_RECENT_DAYS, Math.max(MIN_RECENT_DAYS, stepBase + delta));
    setMode('recent');
    setDaysText(String(next));
  };

  const openPicker = (target: PickerTarget) => {
    const parts = parseDateKey(target === 'start' ? startDate : endDate);
    if (!parts) return;
    setCalendarMonth({ year: parts.year, month: parts.month });
    setPickerTarget(target);
  };

  const selectDay = (dateKey: string) => {
    if (!pickerTarget) return;
    if (pickerTarget === 'start') {
      setStartDate(dateKey);
      if (dateKey > endDate) setEndDate(dateKey);
    } else {
      setEndDate(dateKey);
      if (dateKey < startDate) setStartDate(dateKey);
    }
    setMode('custom');
    setPickerTarget(null);
  };

  const handleApply = () => {
    if (mode === 'recent') {
      if (daysValue === null) {
        daysInputRef.current?.focus();
        return;
      }
      closeWith(() => onApply({ mode: 'recent', days: daysValue }));
      return;
    }
    if (mode === 'all') {
      closeWith(() => onApply({ mode: 'all' }));
      return;
    }
    if (!isValidCustomRange(startDate, endDate, today)) return;
    closeWith(() => onApply({ mode: 'custom', startDate, endDate }));
  };

  return (
    <Modal visible transparent animationType="none" onRequestClose={handleRequestClose} statusBarTranslucent>
      <View style={styles.modalRoot}>
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]}
        />
        <KeyboardAvoidingView behavior="padding" style={styles.sheetHost}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleCancel}
            accessibilityRole="button"
            accessibilityLabel="关闭日期范围设置"
          />
          <Animated.View
            testID={testId('sheet')}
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
              <Text style={styles.title}>
                {pickerTarget === 'start'
                  ? '选择开始日期'
                  : pickerTarget === 'end'
                    ? '选择结束日期'
                    : '日期范围'}
              </Text>
              {pickerTarget ? (
                <Pressable
                  testID={testId('calendar-back')}
                  accessibilityRole="button"
                  onPress={() => setPickerTarget(null)}
                  style={({ pressed }) => [styles.backButton, pressed && styles.controlPressed]}
                >
                  <Text style={styles.backText}>返回</Text>
                </Pressable>
              ) : null}
            </View>

            {pickerTarget ? (
              <>
                <View style={styles.calendarNav}>
                  <Pressable
                    testID={testId('calendar-prev')}
                    accessibilityRole="button"
                    accessibilityLabel="上个月"
                    accessibilityState={{ disabled: !canPrevMonth }}
                    disabled={!canPrevMonth}
                    onPress={() => setCalendarMonth((prev) => shiftCalendarMonth(prev, -1))}
                    style={({ pressed }) => [
                      styles.navButton,
                      !canPrevMonth && styles.controlDisabled,
                      pressed && canPrevMonth && styles.controlPressed,
                    ]}
                  >
                    <Text style={[styles.navText, !canPrevMonth && styles.textDisabled]}>‹</Text>
                  </Pressable>
                  <Text testID={testId('calendar-title')} style={styles.calendarTitle}>
                    {calendarMonth.year}年{calendarMonth.month}月
                  </Text>
                  <Pressable
                    testID={testId('calendar-next')}
                    accessibilityRole="button"
                    accessibilityLabel="下个月"
                    accessibilityState={{ disabled: !canNextMonth }}
                    disabled={!canNextMonth}
                    onPress={() => setCalendarMonth((prev) => shiftCalendarMonth(prev, 1))}
                    style={({ pressed }) => [
                      styles.navButton,
                      !canNextMonth && styles.controlDisabled,
                      pressed && canNextMonth && styles.controlPressed,
                    ]}
                  >
                    <Text style={[styles.navText, !canNextMonth && styles.textDisabled]}>›</Text>
                  </Pressable>
                </View>
                <View style={styles.weekRow}>
                  {WEEKDAY_LABELS.map((label) => (
                    <Text key={label} style={styles.weekLabel}>
                      {label}
                    </Text>
                  ))}
                </View>
                <View style={styles.calendarGrid}>
                  {Array.from({ length: 6 }, (_, row) => (
                    <View key={row} style={styles.calendarRow}>
                      {calendarCells.slice(row * 7, row * 7 + 7).map((dateKey, col) => {
                        if (!dateKey) {
                          return <View key={`blank-${row}-${col}`} style={styles.dayCell} />;
                        }
                        const selected = dateKey === selectedDate;
                        const inRange = dateKey >= startDate && dateKey <= endDate;
                        const disabled = dateKey > today || dateKey < MIN_CUSTOM_DATE;
                        const isToday = dateKey === today;
                        return (
                          <Pressable
                            key={dateKey}
                            testID={testId(`calendar-day-${dateKey}`)}
                            accessibilityRole="button"
                            accessibilityLabel={formatCalendarLabel(dateKey)}
                            accessibilityState={{ selected, disabled }}
                            aria-selected={selected}
                            disabled={disabled}
                            onPress={() => selectDay(dateKey)}
                            style={styles.dayCell}
                          >
                            <View
                              style={[
                                styles.dayCircle,
                                inRange && !selected && styles.dayCircleInRange,
                                selected && styles.dayCircleSelected,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.dayText,
                                  inRange && !selected && styles.dayTextInRange,
                                  isToday && !selected && styles.dayTextToday,
                                  selected && styles.dayTextSelected,
                                  disabled && styles.dayTextDisabled,
                                ]}
                              >
                                {Number(dateKey.slice(8))}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </>
            ) : (
              <>
                <Text style={styles.sectionLabel}>快捷范围</Text>
                <View style={styles.presetRow}>
                  {RANGE_PRESETS.map((preset) => (
                    <PresetButton
                      key={preset.key}
                      testId={testId(`preset-${preset.key}`)}
                      label={preset.label}
                      selected={activePresetKey === preset.key}
                      reduceMotion={reduceMotion}
                      styles={styles}
                      onPress={() => selectPreset(preset.days)}
                    />
                  ))}
                  <PresetButton
                    testId={testId('preset-all')}
                    label="全部"
                    selected={mode === 'all'}
                    reduceMotion={reduceMotion}
                    styles={styles}
                    onPress={() => setMode('all')}
                  />
                </View>

                <View style={styles.daysRow}>
                  <Text style={styles.rowLabel}>最近天数</Text>
                  <View style={styles.stepper}>
                    <Pressable
                      testID={testId('days-minus')}
                      accessibilityRole="button"
                      accessibilityLabel="减少一天"
                      accessibilityState={{ disabled: !canStepDown }}
                      disabled={!canStepDown}
                      onPress={() => stepDays(-1)}
                      style={({ pressed }) => [
                        styles.stepButton,
                        !canStepDown && styles.controlDisabled,
                        pressed && canStepDown && styles.controlPressed,
                      ]}
                    >
                      <Text style={[styles.stepText, !canStepDown && styles.textDisabled]}>−</Text>
                    </Pressable>
                    <Animated.View style={[styles.daysInputFrame, { borderColor: daysBorderColor }]}>
                      <TextInput
                        ref={daysInputRef}
                        testID={testId('days-input')}
                        style={styles.daysInput}
                        value={daysText}
                        onChangeText={handleDaysChange}
                        onFocus={() => setFocused(true)}
                        onBlur={() => setFocused(false)}
                        keyboardType="number-pad"
                        maxLength={3}
                        selectTextOnFocus
                        accessibilityLabel="最近天数"
                      />
                    </Animated.View>
                    <Pressable
                      testID={testId('days-plus')}
                      accessibilityRole="button"
                      accessibilityLabel="增加一天"
                      accessibilityState={{ disabled: !canStepUp }}
                      disabled={!canStepUp}
                      onPress={() => stepDays(1)}
                      style={({ pressed }) => [
                        styles.stepButton,
                        !canStepUp && styles.controlDisabled,
                        pressed && canStepUp && styles.controlPressed,
                      ]}
                    >
                      <Text style={[styles.stepText, !canStepUp && styles.textDisabled]}>+</Text>
                    </Pressable>
                    <Text style={styles.daysUnit}>天</Text>
                  </View>
                </View>

                <Text style={styles.sectionLabel}>自定义起止日期</Text>
                <View style={styles.customRow}>
                  <Pressable
                    testID={testId('start-field')}
                    accessibilityRole="button"
                    accessibilityLabel={`开始日期 ${startDate}`}
                    onPress={() => openPicker('start')}
                    style={({ pressed }) => [
                      styles.dateField,
                      mode === 'custom' && styles.dateFieldActive,
                      pressed && styles.controlPressed,
                    ]}
                  >
                    <Text style={styles.dateCaption}>开始日期</Text>
                    <Text style={styles.dateValue}>{startDate}</Text>
                  </Pressable>
                  <Text style={styles.dateArrow}>至</Text>
                  <Pressable
                    testID={testId('end-field')}
                    accessibilityRole="button"
                    accessibilityLabel={`结束日期 ${endDate}`}
                    onPress={() => openPicker('end')}
                    style={({ pressed }) => [
                      styles.dateField,
                      mode === 'custom' && styles.dateFieldActive,
                      pressed && styles.controlPressed,
                    ]}
                  >
                    <Text style={styles.dateCaption}>结束日期</Text>
                    <Text style={styles.dateValue}>{endDate}</Text>
                  </Pressable>
                </View>

                <View style={styles.errorSlot}>
                  {errorMessage ? (
                    <Text testID={testId('error')} style={styles.error} accessibilityLiveRegion="polite">
                      {errorMessage}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.actions}>
                  <View />
                  <View style={styles.rightActions}>
                    <Pressable
                      testID={testId('cancel')}
                      accessibilityRole="button"
                      onPress={handleCancel}
                      style={({ pressed }) => [styles.textButton, pressed && styles.controlPressed]}
                    >
                      <Text style={styles.cancelText}>取消</Text>
                    </Pressable>
                    <Pressable
                      testID={testId('apply')}
                      accessibilityRole="button"
                      onPress={handleApply}
                      onPressIn={handleApplyPressIn}
                      onPressOut={handleApplyPressOut}
                    >
                      <Animated.View
                        style={[styles.applyButton, { transform: [{ scale: applyScale }] }]}
                      >
                        <Text style={styles.applyText}>应用</Text>
                      </Animated.View>
                    </Pressable>
                  </View>
                </View>
              </>
            )}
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
      minHeight: 24,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: {
      fontSize: 18,
      lineHeight: 24,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    backButton: {
      minHeight: 36,
      paddingHorizontal: 10,
      marginRight: -10,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backText: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.accent,
    },
    sectionLabel: {
      marginTop: 16,
      marginBottom: 8,
      fontSize: 12,
      lineHeight: 16,
      fontWeight: '500',
      color: colors.textMuted,
    },
    presetRow: {
      flexDirection: 'row',
      gap: 8,
    },
    presetButton: {
      flex: 1,
    },
    presetInner: {
      height: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      alignItems: 'center',
      justifyContent: 'center',
    },
    presetInnerSelected: {
      borderColor: colors.accent,
      backgroundColor: colors.headerSurface,
    },
    presetText: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    presetTextSelected: {
      fontWeight: '600',
      color: colors.accent,
    },
    daysRow: {
      marginTop: 16,
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    rowLabel: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    stepper: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    stepButton: {
      width: 40,
      height: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepText: {
      fontSize: 20,
      lineHeight: 22,
      fontWeight: '500',
      color: colors.textPrimary,
    },
    daysInputFrame: {
      width: 58,
      height: 40,
      borderRadius: 10,
      borderWidth: 1,
      backgroundColor: colors.inputBackground,
    },
    daysInput: {
      flex: 1,
      borderRadius: 9,
      paddingHorizontal: 4,
      paddingVertical: 0,
      fontSize: 15,
      fontWeight: '600',
      color: colors.textPrimary,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
      outlineStyle: 'solid',
      outlineWidth: 0,
      outlineColor: 'transparent',
    },
    daysUnit: {
      marginLeft: 2,
      fontSize: 13,
      color: colors.textMuted,
    },
    customRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    dateField: {
      flex: 1,
      height: 52,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      justifyContent: 'center',
    },
    dateFieldActive: {
      borderColor: colors.accent,
    },
    dateCaption: {
      fontSize: 11,
      lineHeight: 14,
      color: colors.textMuted,
    },
    dateValue: {
      marginTop: 1,
      fontSize: 14,
      lineHeight: 18,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    dateArrow: {
      width: 14,
      textAlign: 'center',
      fontSize: 12,
      color: colors.textMuted,
    },
    errorSlot: {
      marginTop: 6,
      height: 18,
      justifyContent: 'center',
    },
    error: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.danger,
    },
    actions: {
      marginTop: 4,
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
    cancelText: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    applyButton: {
      minHeight: 44,
      paddingHorizontal: 20,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
    applyText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.accentText,
    },
    controlPressed: {
      backgroundColor: colors.headerSurface,
    },
    controlDisabled: {
      opacity: 0.4,
    },
    textDisabled: {
      color: colors.textMuted,
    },
    calendarNav: {
      marginTop: 12,
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    navButton: {
      width: 44,
      height: 44,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navText: {
      fontSize: 26,
      lineHeight: 28,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    calendarTitle: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    weekRow: {
      marginTop: 4,
      flexDirection: 'row',
    },
    weekLabel: {
      flex: 1,
      textAlign: 'center',
      fontSize: 11,
      lineHeight: 20,
      fontWeight: '500',
      color: colors.textMuted,
    },
    calendarGrid: {
      marginTop: 4,
    },
    calendarRow: {
      flexDirection: 'row',
    },
    dayCell: {
      flex: 1,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCircle: {
      width: 34,
      height: 34,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayCircleInRange: {
      backgroundColor: colors.headerSurface,
    },
    dayCircleSelected: {
      backgroundColor: colors.accent,
    },
    dayText: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    dayTextToday: {
      fontWeight: '600',
      color: colors.accent,
    },
    dayTextInRange: {
      color: colors.textPrimary,
    },
    dayTextSelected: {
      fontWeight: '600',
      color: colors.accentText,
    },
    dayTextDisabled: {
      color: colors.textMuted,
      opacity: 0.4,
    },
  });
}
