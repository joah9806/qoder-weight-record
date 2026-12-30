// 打卡表格组件：渲染日期 × 指标表格并响应单元格交互；当天点按即可修改，历史日期长按显示进度后修改；不读写存储。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { ReactNode } from 'react';
import { EASE_OUT, MOTION, USE_NATIVE_DRIVER, useAnimatedValue, useReduceMotion } from '../motion';
import {
  CHECK_FIELDS,
  CHECK_FIELD_LABELS,
  type CheckField,
  type DailyRecord,
  type RecordsMap,
  formatShortDate,
  formatWeight,
} from '../records';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type RecordTableProps = {
  dateKeys: string[];
  records: RecordsMap;
  today: string;
  editingDate: string | null;
  onToggle: (dateKey: string, field: CheckField) => void;
  onEditWeight: (dateKey: string) => void;
};

type RecordTableStyles = ReturnType<typeof createStyles>;

type RecordRowProps = {
  dateKey: string;
  record?: DailyRecord;
  isToday: boolean;
  reduceMotion: boolean;
  styles: RecordTableStyles;
  onToggle: (dateKey: string, field: CheckField) => void;
  onEditWeight: (dateKey: string) => void;
  onLongPressRequired: () => void;
  registerWeightCell: (dateKey: string, node: PressableInstance | null) => void;
};

type HoldableCellProps = {
  testID: string;
  accessibilityRole: 'button' | 'checkbox';
  accessibilityLabel: string;
  accessibilityHint?: string;
  accessibilityState?: { checked: boolean };
  style: StyleProp<ViewStyle>;
  styles: RecordTableStyles;
  pressRef?: (node: PressableInstance | null) => void;
  canLongPress: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  children: ReactNode;
};

const LONG_PRESS_DELAY_MS = 500;
const HINT_DURATION_MS = 1600;
const HISTORY_HINT = '长按可修改历史记录';

// 单元格按压：当天与历史都显示表面步进，历史额外显示与长按时长同步的底部进度线
function HoldableCell({
  testID,
  accessibilityRole,
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  style,
  styles,
  pressRef,
  canLongPress,
  onPress,
  onLongPress,
  children,
}: HoldableCellProps) {
  const holdProgress = useAnimatedValue(0);

  useEffect(() => () => holdProgress.stopAnimation(), [holdProgress]);

  const handlePressIn = () => {
    if (!canLongPress) return;
    holdProgress.stopAnimation();
    holdProgress.setValue(0);
    Animated.timing(holdProgress, {
      toValue: 1,
      duration: LONG_PRESS_DELAY_MS,
      easing: Easing.linear,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  };

  const handlePressOut = () => {
    if (!canLongPress) return;
    holdProgress.stopAnimation();
    Animated.timing(holdProgress, {
      toValue: 0,
      duration: MOTION.holdReset,
      easing: EASE_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  };

  return (
    <Pressable
      ref={pressRef}
      testID={testID}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={LONG_PRESS_DELAY_MS}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={({ pressed }) => [style, pressed && styles.cellPressed]}
    >
      {children}
      {canLongPress ? (
        <Animated.View
          pointerEvents="none"
          testID={`${testID}-hold`}
          style={[styles.holdProgress, { transform: [{ scaleX: holdProgress }] }]}
        />
      ) : null}
    </Pressable>
  );
}

// 勾选标记：状态立即写入数据，视觉上以透明度与轻微缩放确认切换
function CheckMark({
  checked,
  reduceMotion,
  styles,
}: {
  checked: boolean;
  reduceMotion: boolean;
  styles: RecordTableStyles;
}) {
  const [mounted, setMounted] = useState(checked);
  const mountedRef = useRef(checked);
  const progress = useAnimatedValue(checked ? 1 : 0);

  useEffect(() => {
    if (checked) {
      if (!mountedRef.current) {
        mountedRef.current = true;
        setMounted(true);
      }
      progress.stopAnimation();
      if (reduceMotion) {
        progress.setValue(1);
        return;
      }
      Animated.timing(progress, {
        toValue: 1,
        duration: MOTION.checkIn,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
      return;
    }

    if (!mountedRef.current) return;
    progress.stopAnimation();
    Animated.timing(progress, {
      toValue: 0,
      duration: reduceMotion ? 0 : MOTION.checkOut,
      easing: EASE_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start(({ finished }) => {
      if (!finished || !mountedRef.current) return;
      mountedRef.current = false;
      setMounted(false);
    });
  }, [checked, progress, reduceMotion]);

  useEffect(() => () => progress.stopAnimation(), [progress]);

  if (!mounted) return null;

  const scale = reduceMotion
    ? 1
    : progress.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1], extrapolate: 'clamp' });

  return (
    <Animated.Text style={[styles.checkText, { opacity: progress, transform: [{ scale }] }]}>
      ✓
    </Animated.Text>
  );
}

function RecordRow({
  dateKey,
  record,
  isToday,
  reduceMotion,
  styles,
  onToggle,
  onEditWeight,
  onLongPressRequired,
  registerWeightCell,
}: RecordRowProps) {
  const label = formatShortDate(dateKey);
  const accessibilityHint = isToday ? undefined : HISTORY_HINT;
  const weightRef = useCallback(
    (node: PressableInstance | null) => registerWeightCell(dateKey, node),
    [dateKey, registerWeightCell],
  );

  return (
    <View style={styles.row}>
      <View style={[styles.cell, styles.dateCol, styles.dateCell]}>
        {isToday ? <View testID="today-mark" style={styles.todayMark} /> : null}
        <Text style={[styles.dateText, isToday && styles.todayDateText]}>{label}</Text>
      </View>
      <HoldableCell
        testID={`cell-${dateKey}-weight`}
        accessibilityRole="button"
        accessibilityLabel={`${label} 体重`}
        accessibilityHint={accessibilityHint}
        style={[styles.cell, styles.weightCol]}
        styles={styles}
        pressRef={weightRef}
        canLongPress={!isToday}
        onPress={() => {
          if (isToday) {
            onEditWeight(dateKey);
          } else {
            onLongPressRequired();
          }
        }}
        onLongPress={isToday ? undefined : () => onEditWeight(dateKey)}
      >
        <Text style={styles.weightText}>
          {record?.weight === undefined ? '' : formatWeight(record.weight)}
        </Text>
      </HoldableCell>
      {CHECK_FIELDS.map((field) => {
        const checked = record?.[field] === true;
        return (
          <HoldableCell
            key={field}
            testID={`cell-${dateKey}-${field}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            accessibilityLabel={`${label} ${CHECK_FIELD_LABELS[field]}`}
            accessibilityHint={accessibilityHint}
            style={[styles.cell, styles.checkCol]}
            styles={styles}
            canLongPress={!isToday}
            onPress={() => {
              if (isToday) {
                onToggle(dateKey, field);
              } else {
                onLongPressRequired();
              }
            }}
            onLongPress={isToday ? undefined : () => onToggle(dateKey, field)}
          >
            <CheckMark checked={checked} reduceMotion={reduceMotion} styles={styles} />
          </HoldableCell>
        );
      })}
    </View>
  );
}

export function RecordTable({
  dateKeys,
  records,
  today,
  editingDate,
  onToggle,
  onEditWeight,
}: RecordTableProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const [hintMounted, setHintMounted] = useState(false);
  const hintAnim = useAnimatedValue(0);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const weightCellRefs = useRef(new Map<string, PressableInstance>());
  const prevEditingDateRef = useRef<string | null>(editingDate);

  const registerWeightCell = useCallback((dateKey: string, node: PressableInstance | null) => {
    if (node) {
      weightCellRefs.current.set(dateKey, node);
    } else {
      weightCellRefs.current.delete(dateKey);
    }
  }, []);

  // 弹窗关闭后把焦点还给触发它的体重单元格
  useEffect(() => {
    const previous = prevEditingDateRef.current;
    prevEditingDateRef.current = editingDate;
    if (previous !== null && editingDate === null) {
      weightCellRefs.current.get(previous)?.focus();
    }
  }, [editingDate]);

  const renderSeparator = useCallback(() => <View style={styles.separator} />, [styles]);

  const hideHint = useCallback(() => {
    hintAnim.stopAnimation();
    if (reduceMotion) {
      hintAnim.setValue(0);
      setHintMounted(false);
      return;
    }
    Animated.timing(hintAnim, {
      toValue: 0,
      duration: MOTION.hintOut,
      easing: EASE_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start(({ finished }) => {
      if (finished) setHintMounted(false);
    });
  }, [hintAnim, reduceMotion]);

  const showLongPressHint = useCallback(() => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    setHintMounted(true);
    hintAnim.stopAnimation();
    if (reduceMotion) {
      hintAnim.setValue(1);
    } else {
      Animated.timing(hintAnim, {
        toValue: 1,
        duration: MOTION.hintIn,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
    }
    hintTimer.current = setTimeout(hideHint, HINT_DURATION_MS);
  }, [hideHint, hintAnim, reduceMotion]);

  useEffect(
    () => () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
      hintAnim.stopAnimation();
    },
    [hintAnim],
  );

  const hintTranslateY = hintAnim.interpolate({
    inputRange: [0, 1],
    outputRange: reduceMotion ? [0, 0] : [6, 0],
  });

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={[styles.headerText, styles.dateCol, styles.dateCell, styles.dateHeaderText]}>
            日期
          </Text>
          <Text style={[styles.headerText, styles.weightCol]}>体重</Text>
          {CHECK_FIELDS.map((field) => (
            <Text key={field} style={[styles.headerText, styles.checkCol]}>
              {CHECK_FIELD_LABELS[field]}
            </Text>
          ))}
        </View>
        <FlatList
          key={`${dateKeys[0] ?? ''}|${dateKeys[dateKeys.length - 1] ?? ''}|${dateKeys.length}`}
          data={dateKeys}
          extraData={reduceMotion}
          keyExtractor={(item) => item}
          renderItem={({ item }) => (
            <RecordRow
              dateKey={item}
              record={records[item]}
              isToday={item === today}
              reduceMotion={reduceMotion}
              styles={styles}
              onToggle={onToggle}
              onEditWeight={onEditWeight}
              onLongPressRequired={showLongPressHint}
              registerWeightCell={registerWeightCell}
            />
          )}
          ItemSeparatorComponent={renderSeparator}
          showsVerticalScrollIndicator={false}
          initialNumToRender={20}
        />
      </View>
      {hintMounted ? (
        <View style={styles.hintWrap} pointerEvents="none">
          <Animated.View
            testID="history-long-press-hint"
            accessibilityLiveRegion="polite"
            style={[
              styles.hintPill,
              { opacity: hintAnim, transform: [{ translateY: hintTranslateY }] },
            ]}
          >
            <Text style={styles.hintText}>{HISTORY_HINT}</Text>
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
    },
    card: {
      flex: 1,
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    headerRow: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.headerSurface,
    },
    headerText: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.textMuted,
      textAlign: 'center',
    },
    dateHeaderText: {
      textAlign: 'left',
    },
    row: {
      height: 48,
      flexDirection: 'row',
      alignItems: 'stretch',
    },
    cell: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    cellPressed: {
      backgroundColor: colors.headerSurface,
    },
    dateCol: {
      flex: 1.15,
    },
    weightCol: {
      flex: 1.5,
    },
    checkCol: {
      flex: 1,
    },
    dateCell: {
      alignItems: 'flex-start',
      paddingLeft: 16,
    },
    todayMark: {
      position: 'absolute',
      left: 4,
      top: 14,
      width: 3,
      height: 20,
      borderRadius: 2,
      backgroundColor: colors.accent,
    },
    dateText: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    todayDateText: {
      color: colors.accent,
    },
    weightText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    checkText: {
      fontSize: 17,
      fontWeight: '500',
      color: colors.textPrimary,
    },
    holdProgress: {
      position: 'absolute',
      left: 4,
      right: 4,
      bottom: 0,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.accent,
      transformOrigin: ['0%', '50%', 0],
    },
    separator: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    hintWrap: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 24,
      alignItems: 'center',
    },
    hintPill: {
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.headerSurface,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    hintText: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.textSecondary,
    },
  });
}
