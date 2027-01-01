// 饮食栏目页面：展示所选日期的 16+8 进食窗口、三餐时间与窗口内外状态、按所选日期范围汇总的饮食概览，并分发日期切换、窗口步进与餐次点击事件；不直接读写存储。
import { Fragment, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { DateRangeSelection } from '../dateRange';
import {
  compareMealWithWindow,
  formatDietDateLabel,
  formatMealSummary,
  getDayWindowStart,
  getDietOverview,
  getNextDietDateKey,
  getPrevDietDateKey,
  getWindowEnd,
  getWindowSegments,
  summarizeDietDay,
  DIET_MEALS,
  DIET_MEAL_LABELS,
  type DietData,
  type DietMeal,
} from '../diet';
import { withAlpha, type ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type DietScreenProps = {
  data: DietData;
  dateKey: string;
  today: string;
  overviewRange: DateRangeSelection;
  onChangeDate: (dateKey: string) => void;
  onStepWindowStart: (deltaSteps: number) => void;
  onPressMeal: (meal: DietMeal) => void;
};

type DietStyles = ReturnType<typeof createStyles>;

function toPercent(fraction: number): `${number}%` {
  return `${Math.min(100, Math.max(0, fraction * 100))}%`;
}

function ChevronIcon({ direction, color }: { direction: 'left' | 'right'; color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path
        d={direction === 'left' ? 'M14.5 6l-6 6 6 6' : 'M9.5 6l6 6-6 6'}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function StepIcon({ type, color }: { type: 'minus' | 'plus'; color: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
      <Path
        d={type === 'minus' ? 'M5 12h14' : 'M12 5v14M5 12h14'}
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </Svg>
  );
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
  onStepWindowStart,
  onPressMeal,
}: DietScreenProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const dayRecord = data.days[dateKey];
  const windowStart = getDayWindowStart(data, dateKey);
  const windowEnd = getWindowEnd(windowStart);
  const segments = getWindowSegments(windowStart);
  const summary = summarizeDietDay(dayRecord, windowStart);
  const overview = getDietOverview(data, overviewRange, today);
  const showMonth = overview.days.some((day) => day.monthNumber !== overview.days[0]?.monthNumber);
  const isToday = dateKey === today;
  const prevDateKey = getPrevDietDateKey(dateKey);
  const nextDateKey = getNextDietDateKey(dateKey, today);
  const summaryTone = summary.recorded === 0 ? 'muted' : summary.allInWindow ? 'ok' : 'warn';

  return (
    <ScrollView
      testID="diet-screen"
      style={styles.root}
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
        <View style={styles.navGroup}>
          <Pressable
            testID="diet-date-prev"
            accessibilityRole="button"
            accessibilityLabel="前一天"
            onPress={() => onChangeDate(prevDateKey)}
            style={({ pressed }) => [styles.navButton, pressed && styles.controlPressed]}
          >
            <ChevronIcon direction="left" color={colors.textSecondary} />
          </Pressable>
          <Pressable
            testID="diet-date-next"
            accessibilityRole="button"
            accessibilityLabel="后一天"
            accessibilityState={{ disabled: nextDateKey === null }}
            disabled={nextDateKey === null}
            onPress={() => {
              if (nextDateKey) onChangeDate(nextDateKey);
            }}
            style={({ pressed }) => [
              styles.navButton,
              nextDateKey === null && styles.navButtonDisabled,
              pressed && nextDateKey !== null && styles.controlPressed,
            ]}
          >
            <ChevronIcon direction="right" color={colors.textSecondary} />
          </Pressable>
        </View>
      </View>

      <View testID="diet-window-card" style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>进食窗口</Text>
          <View style={styles.modeBadge}>
            <Text style={styles.modeBadgeText}>16+8</Text>
          </View>
        </View>

        <View style={styles.timeRow}>
          <View style={styles.stepper}>
            <Pressable
              testID="diet-window-minus"
              accessibilityRole="button"
              accessibilityLabel="开始时间减 30 分钟"
              onPress={() => onStepWindowStart(-1)}
              style={({ pressed }) => [styles.stepButton, pressed && styles.controlPressed]}
            >
              <StepIcon type="minus" color={colors.textSecondary} />
            </Pressable>
            <View style={styles.timeBlock}>
              <Text testID="diet-window-start" style={styles.timeValue}>
                {windowStart}
              </Text>
              <Text style={styles.timeLabel}>开始</Text>
            </View>
            <Pressable
              testID="diet-window-plus"
              accessibilityRole="button"
              accessibilityLabel="开始时间加 30 分钟"
              onPress={() => onStepWindowStart(1)}
              style={({ pressed }) => [styles.stepButton, pressed && styles.controlPressed]}
            >
              <StepIcon type="plus" color={colors.textSecondary} />
            </Pressable>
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
          <View testID="diet-timeline" style={styles.timelineTrack}>
            {segments.map((segment, index) => (
              <View
                key={`${segment.start}-${index}`}
                testID={`diet-timeline-segment-${index}`}
                style={[
                  styles.timelineFill,
                  {
                    left: toPercent(segment.start / 1440),
                    width: toPercent(segment.duration / 1440),
                  },
                ]}
              />
            ))}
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
    </ScrollView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
    },
    content: {
      gap: 12,
      paddingBottom: 16,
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
    navGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    navButton: {
      width: 36,
      height: 36,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navButtonDisabled: {
      opacity: 0.35,
    },
    controlPressed: {
      backgroundColor: colors.headerSurface,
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
      justifyContent: 'space-between',
    },
    stepper: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    stepButton: {
      width: 32,
      height: 32,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.inputBackground,
      alignItems: 'center',
      justifyContent: 'center',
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
      overflow: 'hidden',
      backgroundColor: colors.headerSurface,
      position: 'relative',
    },
    timelineFill: {
      position: 'absolute',
      top: 0,
      bottom: 0,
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
