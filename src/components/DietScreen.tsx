// 饮食栏目页面：顶部按钮切换进食窗口（含三餐记录）与饮食概览，仅显示当前功能；进食窗口展示所选日期的 16+8 窗口与三餐状态，按住时间轴绿色时间段左右滑动调整窗口开始时间，饮食概览按所选日期范围汇总并可通过日期格切换查看日期；不直接读写存储。
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type ScrollViewInstance,
} from 'react-native';
import type { DateRangeSelection } from '../dateRange';
import {
  compareMealWithWindow,
  formatDietDateLabel,
  formatMealSummary,
  getDayWindowStart,
  getDietOverview,
  getWindowEnd,
  getWindowSegments,
  shiftWindowStart,
  summarizeDietDay,
  DIET_MEALS,
  DIET_MEAL_LABELS,
  WINDOW_STEP_MINUTES,
  type DietData,
  type DietMeal,
} from '../diet';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  useReduceMotion,
} from '../motion';
import { withAlpha, type ThemeColors } from '../theme';
import { useSwipeDragFlag } from '../swipeDrag';
import { useTheme } from '../useTheme';
import { FeatureTabBar } from './FeatureTabBar';

type DietFeature = 'window' | 'overview';

const DIET_FEATURES: { key: DietFeature; label: string }[] = [
  { key: 'window', label: '进食窗口' },
  { key: 'overview', label: '饮食概览' },
];

type DietScreenProps = {
  data: DietData;
  dateKey: string;
  today: string;
  overviewRange: DateRangeSelection;
  onChangeDate: (dateKey: string) => void;
  onWindowStartChange: (nextStart: string) => void;
  onPressMeal: (meal: DietMeal) => void;
};

type DietStyles = ReturnType<typeof createStyles>;

const SEGMENT_ACTIVE_SCALE = 1.5;
const STEPS_PER_DAY = (24 * 60) / WINDOW_STEP_MINUTES;

function toPercent(fraction: number): `${number}%` {
  return `${Math.min(100, Math.max(0, fraction * 100))}%`;
}

// 放大开始时让绿色段向靠墙的一侧收起，避免贴边时放大到时间轴外
function segmentOriginX(segment: { start: number; duration: number }): number {
  const left = segment.start / 1440;
  const width = segment.duration / 1440;
  const scaleDelta = SEGMENT_ACTIVE_SCALE - 1;
  if (width <= 0 || scaleDelta <= 0) return 0.5;
  const upper = left / (scaleDelta * width);
  const lower = 1 - (1 - left - width) / (scaleDelta * width);
  return Math.min(1, Math.max(0, Math.min(Math.max(0.5, lower), upper)));
}

function DayDot({
  status,
  dateKey,
  styles,
}: {
  status: 'complete' | 'warning' | 'none';
  dateKey: string;
  styles: DietStyles;
}) {
  return (
    <View
      testID={`diet-overview-dot-${dateKey}`}
      style={[
        styles.dayDot,
        status === 'complete'
          ? styles.dayDotComplete
          : status === 'warning'
            ? styles.dayDotWarning
            : styles.dayDotNone,
      ]}
    >
      {status === 'complete' ? (
        <Text style={styles.dayDotCompleteText}>✓</Text>
      ) : status === 'warning' ? (
        <Text style={styles.dayDotWarningText}>!</Text>
      ) : null}
    </View>
  );
}

export function DietScreen({
  data,
  dateKey,
  today,
  overviewRange,
  onChangeDate,
  onWindowStartChange,
  onPressMeal,
}: DietScreenProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const setSwipeDragActive = useSwipeDragFlag();
  const [activeFeature, setActiveFeature] = useState<DietFeature>('window');
  const scrollRef = useRef<ScrollViewInstance>(null);
  const segmentScale = useAnimatedValue(1);
  const trackWidthRef = useRef(0);
  const dragStartXRef = useRef(0);
  const dragBaseStartRef = useRef<string | null>(null);
  const lastEmittedStartRef = useRef<string | null>(null);

  const dayRecord = data.days[dateKey];
  const windowStart = getDayWindowStart(data, dateKey);
  const windowEnd = getWindowEnd(windowStart);
  const segments = getWindowSegments(windowStart);
  const summary = summarizeDietDay(dayRecord, windowStart);
  const overview = getDietOverview(data, overviewRange, today);
  const showMonth = overview.days.some((day) => day.monthNumber !== overview.days[0]?.monthNumber);
  const isToday = dateKey === today;
  const summaryTone = summary.recorded === 0 ? 'muted' : summary.allInWindow ? 'ok' : 'warn';

  const animateSegmentScale = useCallback(
    (toValue: number) => {
      segmentScale.stopAnimation();
      if (reduceMotion) {
        segmentScale.setValue(1);
        return;
      }
      Animated.timing(segmentScale, {
        toValue,
        duration: MOTION.state,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
    },
    [reduceMotion, segmentScale],
  );

  useEffect(
    () => () => {
      segmentScale.stopAnimation();
    },
    [segmentScale],
  );

  const handleSegmentGrant = (event: GestureResponderEvent) => {
    dragStartXRef.current = event.nativeEvent.pageX;
    dragBaseStartRef.current = windowStart;
    lastEmittedStartRef.current = windowStart;
    setSwipeDragActive(true);
    animateSegmentScale(SEGMENT_ACTIVE_SCALE);
  };

  const handleSegmentMove = (event: GestureResponderEvent) => {
    const baseStart = dragBaseStartRef.current;
    const trackWidth = trackWidthRef.current;
    if (!baseStart || trackWidth <= 0) return;
    const deltaSteps = Math.round(
      ((event.nativeEvent.pageX - dragStartXRef.current) / trackWidth) * STEPS_PER_DAY,
    );
    const nextStart = shiftWindowStart(baseStart, deltaSteps);
    if (nextStart === lastEmittedStartRef.current) return;
    lastEmittedStartRef.current = nextStart;
    onWindowStartChange(nextStart);
  };

  const finishSegmentDrag = () => {
    dragBaseStartRef.current = null;
    lastEmittedStartRef.current = null;
    setSwipeDragActive(false);
    animateSegmentScale(1);
  };

  const handleSegmentAccessibilityAction = (actionName: string) => {
    if (actionName === 'increment') {
      onWindowStartChange(shiftWindowStart(windowStart, 1));
    } else if (actionName === 'decrement') {
      onWindowStartChange(shiftWindowStart(windowStart, -1));
    }
  };

  const handleFeatureChange = (next: DietFeature) => {
    if (next === activeFeature) return;
    finishSegmentDrag();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setActiveFeature(next);
  };

  return (
    <View testID="diet-screen" style={styles.root}>
      <FeatureTabBar
        items={DIET_FEATURES}
        activeKey={activeFeature}
        onChange={handleFeatureChange}
        testIDPrefix="diet-feature"
        testID="diet-feature-bar"
      />
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.dateRow}>
          <View style={styles.dateTitleWrap}>
            <Text testID="diet-date-label" style={styles.dateTitle} numberOfLines={1}>
              {formatDietDateLabel(dateKey)}
            </Text>
            {isToday ? (
              <View testID="diet-date-today" style={styles.todayTag}>
                <Text style={styles.todayTagText}>今天</Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={[styles.featurePane, activeFeature !== 'window' && styles.hidden]}>
          <View testID="diet-window-card" style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>进食窗口</Text>
              <View style={styles.modeBadge}>
                <Text style={styles.modeBadgeText}>16+8</Text>
              </View>
            </View>

            <View style={styles.timeRow}>
              <View style={styles.timeBlock}>
                <Text testID="diet-window-start" style={styles.timeValue}>
                  {windowStart}
                </Text>
                <Text style={styles.timeLabel}>开始</Text>
              </View>
              <Text style={styles.timeDash}>—</Text>
              <View style={styles.timeBlock}>
                <Text testID="diet-window-end" style={styles.timeValue}>
                  {windowEnd.endTime}
                </Text>
                <Text style={styles.timeLabel}>{windowEnd.endsNextDay ? '次日结束' : '结束'}</Text>
              </View>
            </View>

            <View style={styles.timeline}>
              <View
                testID="diet-timeline"
                style={styles.timelineTrack}
                onLayout={(event) => {
                  trackWidthRef.current = event.nativeEvent.layout.width;
                }}
              >
                {[segments[0], segments[1] ?? null].map((segment, index) => {
                  const hasSegment = segment !== null;
                  return (
                    <View
                      key={`segment-${index}`}
                      testID={`diet-timeline-hit-${index}`}
                      accessible={hasSegment}
                      accessibilityRole={hasSegment ? 'adjustable' : undefined}
                      accessibilityLabel={
                        hasSegment
                          ? `进食窗口 ${windowStart} 至 ${windowEnd.endTime}，左右滑动调整`
                          : undefined
                      }
                      accessibilityActions={
                        hasSegment
                          ? [
                              { name: 'increment', label: '延后 30 分钟' },
                              { name: 'decrement', label: '提前 30 分钟' },
                            ]
                          : undefined
                      }
                      onAccessibilityAction={
                        hasSegment
                          ? (event) => handleSegmentAccessibilityAction(event.nativeEvent.actionName)
                          : undefined
                      }
                      onStartShouldSetResponder={() => hasSegment}
                      onMoveShouldSetResponder={() => hasSegment}
                      onResponderTerminationRequest={() => false}
                      onResponderGrant={handleSegmentGrant}
                      onResponderMove={handleSegmentMove}
                      onResponderRelease={finishSegmentDrag}
                      onResponderTerminate={finishSegmentDrag}
                      pointerEvents={hasSegment ? 'auto' : 'none'}
                      style={[
                        styles.timelineHitArea,
                        {
                          left: toPercent(segment ? segment.start / 1440 : 0),
                          width: toPercent(segment ? segment.duration / 1440 : 0),
                        },
                      ]}
                    >
                      {segment ? (
                        <Animated.View
                          testID={`diet-timeline-segment-${index}`}
                          style={[
                            styles.timelineFill,
                            {
                              transform: [{ scale: segmentScale }],
                              transformOrigin: `${segmentOriginX(segment) * 100}% 50%`,
                            },
                          ]}
                        />
                      ) : null}
                    </View>
                  );
                })}
              </View>
              <View style={styles.timelineTicks}>
                {['0', '6', '12', '18', '24'].map((tick) => (
                  <Text key={tick} style={styles.timelineTick}>
                    {tick}
                  </Text>
                ))}
              </View>
            </View>

            <View style={styles.windowMeta}>
              <Text style={styles.windowMetaText}>禁食 16 小时</Text>
              <Text style={[styles.windowMetaText, styles.windowMetaEat]}>进食 8 小时</Text>
            </View>
          </View>

          <View testID="diet-meals-card" style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>三餐记录</Text>
              <Text
                testID="diet-meal-summary"
                style={[
                  styles.summary,
                  summaryTone === 'ok'
                    ? styles.summaryOk
                    : summaryTone === 'warn'
                      ? styles.summaryWarn
                      : styles.summaryMuted,
                ]}
              >
                {formatMealSummary(summary)}
              </Text>
            </View>

            <View style={styles.mealList}>
              {DIET_MEALS.map((meal, index) => {
                const timeText = dayRecord?.meals[meal];
                const status = timeText ? compareMealWithWindow(timeText, windowStart) : null;
                const mealLabel = DIET_MEAL_LABELS[meal];
                const statusLabel = status === 'in' ? '窗口内' : status === 'out' ? '窗口外' : '未记录';
                return (
                  <Fragment key={meal}>
                    {index > 0 ? <View style={styles.mealDivider} /> : null}
                    <Pressable
                      testID={`diet-meal-${meal}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${mealLabel}，${timeText ?? '未记录'}${status ? `，${statusLabel}` : ''}`}
                      accessibilityHint={`记录${mealLabel}时间`}
                      onPress={() => onPressMeal(meal)}
                      style={({ pressed }) => [styles.mealRow, pressed && styles.rowPressed]}
                    >
                      <View style={styles.mealInfo}>
                        <Text style={styles.mealName}>{mealLabel}</Text>
                        <Text
                          testID={`diet-meal-time-${meal}`}
                          style={[styles.mealTime, !timeText && styles.mealTimeEmpty]}
                          numberOfLines={1}
                        >
                          {timeText ?? '未记录'}
                        </Text>
                      </View>
                      <View
                        testID={`diet-meal-status-${meal}`}
                        style={[
                          styles.statusPill,
                          status === 'in'
                            ? styles.statusIn
                            : status === 'out'
                              ? styles.statusOut
                              : styles.statusRecord,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusText,
                            status === 'in'
                              ? styles.statusTextIn
                              : status === 'out'
                                ? styles.statusTextOut
                                : styles.statusTextRecord,
                          ]}
                        >
                          {status ? statusLabel : '记录'}
                        </Text>
                      </View>
                    </Pressable>
                  </Fragment>
                );
              })}
            </View>
          </View>
        </View>

        <View style={[styles.featurePane, activeFeature !== 'overview' && styles.hidden]}>
          <View testID="diet-overview-card" style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>饮食概览</Text>
              <Text testID="diet-overview-summary" style={styles.overviewSummary}>
                达标 {overview.completeDays} 天
              </Text>
            </View>

            <View style={styles.overviewGrid}>
              {overview.days.map((day) => {
                const selected = day.dateKey === dateKey;
                const statusLabel =
                  day.status === 'complete' ? '达标' : day.status === 'warning' ? '未达标' : '未记录';
                return (
                  <View key={day.dateKey} style={styles.overviewCellWrap}>
                    <Pressable
                      testID={`diet-overview-day-${day.dateKey}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatDietDateLabel(day.dateKey)}${day.isToday ? ' 今天' : ''}，${statusLabel}`}
                      accessibilityState={{ selected }}
                      aria-selected={selected}
                      onPress={() => onChangeDate(day.dateKey)}
                      style={({ pressed }) => [
                        styles.overviewCell,
                        selected && styles.overviewCellSelected,
                        pressed && styles.rowPressed,
                      ]}
                    >
                      <Text style={styles.overviewWeekday}>{day.weekdayLabel}</Text>
                      <Text style={[styles.overviewDate, selected && styles.overviewDateSelected]}>
                        {showMonth ? `${day.monthNumber}/${day.dayNumber}` : day.dayNumber}
                      </Text>
                      <DayDot status={day.status} dateKey={day.dateKey} styles={styles} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
    },
    scroll: {
      flex: 1,
    },
    content: {
      gap: 12,
      paddingBottom: 16,
    },
    featurePane: {
      gap: 12,
    },
    hidden: {
      display: 'none',
    },
    dateRow: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingHorizontal: 4,
    },
    dateTitleWrap: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    dateTitle: {
      flexShrink: 1,
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: colors.textPrimary,
    },
    todayTag: {
      height: 20,
      paddingHorizontal: 8,
      borderRadius: 10,
      backgroundColor: colors.headerSurface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    todayTagText: {
      fontSize: 11,
      lineHeight: 15,
      fontWeight: '500',
      color: colors.accent,
    },
    card: {
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: 20,
      backgroundColor: colors.surface,
    },
    cardHead: {
      minHeight: 26,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    cardTitle: {
      fontSize: 20,
      lineHeight: 26,
      fontWeight: '600',
      letterSpacing: 0.1,
      color: colors.textPrimary,
    },
    modeBadge: {
      height: 24,
      paddingHorizontal: 10,
      borderRadius: 12,
      backgroundColor: colors.headerSurface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modeBadgeText: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: '600',
      letterSpacing: 0.4,
      color: colors.accent,
    },
    timeRow: {
      marginTop: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
    },
    timeBlock: {
      minWidth: 82,
      alignItems: 'center',
    },
    timeValue: {
      fontSize: 28,
      lineHeight: 34,
      fontWeight: '600',
      letterSpacing: 0.2,
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    timeLabel: {
      marginTop: 2,
      fontSize: 11,
      lineHeight: 15,
      color: colors.textMuted,
    },
    timeDash: {
      marginBottom: 16,
      paddingHorizontal: 2,
      fontSize: 18,
      lineHeight: 24,
      color: colors.textMuted,
    },
    timeline: {
      marginTop: 16,
    },
    timelineTrack: {
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.headerSurface,
      position: 'relative',
    },
    timelineHitArea: {
      position: 'absolute',
      top: -11,
      height: 32,
      justifyContent: 'center',
      zIndex: 1,
    },
    timelineFill: {
      width: '100%',
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.accent,
    },
    timelineTicks: {
      marginTop: 7,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    timelineTick: {
      fontSize: 11,
      lineHeight: 15,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    windowMeta: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    windowMetaText: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
    },
    windowMetaEat: {
      color: colors.accent,
      fontWeight: '500',
    },
    summary: {
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '500',
      fontVariant: ['tabular-nums'],
    },
    summaryMuted: {
      color: colors.textMuted,
    },
    summaryWarn: {
      color: colors.warning,
    },
    summaryOk: {
      color: colors.accent,
    },
    mealList: {
      marginTop: 10,
    },
    mealRow: {
      height: 56,
      marginHorizontal: -8,
      paddingHorizontal: 8,
      borderRadius: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    rowPressed: {
      backgroundColor: colors.headerSurface,
    },
    mealDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    mealInfo: {
      flexShrink: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 10,
    },
    mealName: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    mealTime: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    mealTimeEmpty: {
      opacity: 0.78,
    },
    statusPill: {
      height: 30,
      paddingHorizontal: 12,
      borderRadius: 15,
      borderWidth: 1,
      flexShrink: 0,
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
    statusRecord: {
      borderColor: colors.accent,
      backgroundColor: 'transparent',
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
    statusTextRecord: {
      color: colors.accent,
    },
    overviewSummary: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    overviewGrid: {
      marginTop: 12,
      flexDirection: 'row',
      flexWrap: 'wrap',
      rowGap: 2,
    },
    overviewCellWrap: {
      width: '14.2857%',
      alignItems: 'center',
    },
    overviewCell: {
      width: '100%',
      maxWidth: 44,
      paddingTop: 6,
      paddingBottom: 5,
      borderRadius: 12,
      alignItems: 'center',
    },
    overviewCellSelected: {
      backgroundColor: colors.headerSurface,
    },
    overviewWeekday: {
      fontSize: 11,
      lineHeight: 14,
      color: colors.textMuted,
    },
    overviewDate: {
      marginTop: 2,
      fontSize: 14,
      lineHeight: 18,
      fontWeight: '500',
      color: colors.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    overviewDateSelected: {
      color: colors.textPrimary,
      fontWeight: '600',
    },
    dayDot: {
      width: 16,
      height: 16,
      marginTop: 5,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayDotComplete: {
      backgroundColor: colors.accent,
    },
    dayDotWarning: {
      backgroundColor: withAlpha(colors.warning, 0.14),
      borderWidth: 1,
      borderColor: colors.warning,
    },
    dayDotNone: {
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    dayDotCompleteText: {
      fontSize: 9,
      lineHeight: 11,
      fontWeight: '700',
      color: colors.accentText,
    },
    dayDotWarningText: {
      fontSize: 9,
      lineHeight: 11,
      fontWeight: '700',
      color: colors.warning,
    },
  });
}
