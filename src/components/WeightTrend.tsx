// 体重趋势组件：按时间范围汇总并绘制体重折线图，提供选中态与图表过渡动效；仅读取记录，不修改打卡数据。
import { useEffect, useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  usePressScaleValue,
  useReduceMotion,
} from '../motion';
import { formatShortDate, formatWeight, type RecordsMap } from '../records';
import type { ThemeColors } from '../theme';
import {
  DEFAULT_TREND_RANGE,
  TREND_RANGES,
  buildTrendChart,
  collectWeightPoints,
  formatWeightChange,
  summarizeWeights,
  type TrendRange,
  type TrendRangeOption,
} from '../trend';
import { useTheme } from '../useTheme';

const CHART_HEIGHT = 200;

type WeightTrendProps = {
  records: RecordsMap;
  today: string;
};

type TrendStyles = ReturnType<typeof createStyles>;

type TrendRangeTabProps = {
  option: TrendRangeOption;
  selected: boolean;
  reduceMotion: boolean;
  colors: ThemeColors;
  styles: TrendStyles;
  onPress: () => void;
};

function TrendRangeTab({
  option,
  selected,
  reduceMotion,
  colors,
  styles,
  onPress,
}: TrendRangeTabProps) {
  const selection = useAnimatedValue(selected ? 1 : 0);
  const { scale, onPressIn, onPressOut } = usePressScaleValue(0.97, reduceMotion);

  useEffect(() => {
    if (reduceMotion) {
      selection.stopAnimation();
      selection.setValue(selected ? 1 : 0);
      return;
    }
    Animated.timing(selection, {
      toValue: selected ? 1 : 0,
      duration: MOTION.state,
      easing: EASE_OUT,
      useNativeDriver: false,
    }).start();
  }, [reduceMotion, selected, selection]);

  useEffect(() => () => selection.stopAnimation(), [selection]);

  const backgroundColor = selection.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.inputBackground, colors.headerSurface],
  });
  const color = selection.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.textSecondary, colors.accent],
  });

  return (
    <Pressable
      testID={`trend-range-${option.key}`}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      aria-selected={selected}
      accessibilityLabel={option.label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={styles.rangeTab}
    >
      <Animated.View style={[styles.rangePill, { transform: [{ scale }] }]}>
        <Animated.View style={[styles.rangePillFill, { backgroundColor }]}>
          <Animated.Text style={[styles.rangeText, { color }]}>{option.label}</Animated.Text>
          <Animated.View style={[styles.rangeMark, { opacity: selection }]} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

export function WeightTrend({ records, today }: WeightTrendProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const [range, setRange] = useState<TrendRange>(DEFAULT_TREND_RANGE);
  const [chartWidth, setChartWidth] = useState(0);
  const chartOpacity = useAnimatedValue(1);

  const rangeOption = TREND_RANGES.find((option) => option.key === range) ?? TREND_RANGES[1];
  const points = useMemo(
    () => collectWeightPoints(records, today, range),
    [records, today, range],
  );
  const summary = useMemo(() => summarizeWeights(points), [points]);
  const hasAnyWeight = useMemo(
    () => collectWeightPoints(records, today, 'all').length > 0,
    [records, today],
  );
  const geometry = useMemo(() => {
    if (!summary || chartWidth <= 0) return null;
    return buildTrendChart(points, today, range, chartWidth, CHART_HEIGHT);
  }, [points, summary, today, range, chartWidth]);

  useEffect(() => {
    if (reduceMotion) {
      chartOpacity.stopAnimation();
      chartOpacity.setValue(1);
      return;
    }
    chartOpacity.stopAnimation();
    Animated.timing(chartOpacity, {
      toValue: 1,
      duration: MOTION.chartFade,
      easing: EASE_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
    return () => chartOpacity.stopAnimation();
  }, [chartOpacity, range, reduceMotion]);

  const handleRangeChange = (next: TrendRange) => {
    if (next === range) return;
    chartOpacity.stopAnimation();
    chartOpacity.setValue(0);
    setRange(next);
  };

  const handleChartLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    setChartWidth((prev) => (prev === nextWidth ? prev : nextWidth));
  };

  return (
    <View testID="trend-card" style={styles.card}>
      <Text style={styles.title}>体重趋势</Text>
      <Text style={styles.subtitle}>查看不同时间范围内的体重变化（单位：斤）</Text>

      <View style={styles.rangeRow} accessibilityRole="tablist">
        {TREND_RANGES.map((option) => (
          <TrendRangeTab
            key={option.key}
            option={option}
            selected={option.key === range}
            reduceMotion={reduceMotion}
            colors={colors}
            styles={styles}
            onPress={() => handleRangeChange(option.key)}
          />
        ))}
      </View>

      {summary ? (
        <>
          <View style={styles.latestRow}>
            <View>
              <Text style={styles.caption}>最新体重 · {formatShortDate(summary.latest.dateKey)}</Text>
              <Text testID="trend-latest" style={styles.latestValue}>
                {formatWeight(summary.latest.weight)}
                <Text style={styles.latestUnit}> 斤</Text>
              </Text>
            </View>
            <View testID="trend-change" style={styles.changeBox}>
              <Text style={styles.changeCaption}>较区间首日</Text>
              <Text style={styles.changeValue}>{formatWeightChange(summary.change)} 斤</Text>
            </View>
          </View>

          <View style={styles.statsRow}>
            <View testID="trend-average" style={styles.stat}>
              <Text style={styles.statLabel}>平均值</Text>
              <Text style={styles.statValue}>{formatWeight(summary.average)} 斤</Text>
            </View>
            <View testID="trend-min" style={[styles.stat, styles.statDivider]}>
              <Text style={styles.statLabel}>最低</Text>
              <Text style={styles.statValue}>{formatWeight(summary.min)} 斤</Text>
            </View>
            <View testID="trend-max" style={[styles.stat, styles.statDivider]}>
              <Text style={styles.statLabel}>最高</Text>
              <Text style={styles.statValue}>{formatWeight(summary.max)} 斤</Text>
            </View>
          </View>

          <Text testID="trend-range-summary" style={styles.chartCaption}>
            {rangeOption.label} · 共 {summary.count} 条记录
          </Text>
          <Animated.View
            testID="trend-chart"
            style={[styles.chart, { opacity: chartOpacity }]}
            onLayout={handleChartLayout}
          >
            {geometry ? (
              <Svg width={geometry.width} height={geometry.height}>
                {geometry.yTicks.map((tick) => (
                  <Line
                    key={`grid-${tick.value}`}
                    x1={geometry.plot.left}
                    y1={tick.y}
                    x2={geometry.plot.right}
                    y2={tick.y}
                    stroke={colors.border}
                    strokeWidth={1}
                  />
                ))}
                {geometry.yTicks.map((tick) => (
                  <SvgText
                    key={`y-${tick.value}`}
                    x={geometry.plot.left - 6}
                    y={tick.y + 4}
                    fontSize={11}
                    fill={colors.textMuted}
                    textAnchor="end"
                  >
                    {tick.label}
                  </SvgText>
                ))}
                {geometry.areaPath ? (
                  <Path d={geometry.areaPath} fill={colors.accent} fillOpacity={0.12} />
                ) : null}
                <Path
                  d={geometry.linePath}
                  fill="none"
                  stroke={colors.accent}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {geometry.points.map((point, index) => (
                  <Circle
                    key={point.dateKey}
                    cx={point.x}
                    cy={point.y}
                    r={index === geometry.points.length - 1 ? 4.5 : 3}
                    fill={colors.accent}
                    stroke={colors.surface}
                    strokeWidth={1.5}
                  />
                ))}
                {geometry.xLabels.map((label) => (
                  <SvgText
                    key={`x-${label.anchor}`}
                    x={label.x}
                    y={geometry.height - 6}
                    fontSize={11}
                    fill={colors.textMuted}
                    textAnchor={label.anchor}
                  >
                    {label.label}
                  </SvgText>
                ))}
              </Svg>
            ) : null}
          </Animated.View>
        </>
      ) : (
        <View testID="trend-empty" style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>所选时间范围暂无体重记录</Text>
          <Text style={styles.emptyText}>
            {hasAnyWeight
              ? '该时间范围内没有体重记录，可以切换其他时间范围查看'
              : '先在主页记录体重，保存后自动生成趋势'}
          </Text>
        </View>
      )}

      <Text style={styles.disclaimer}>趋势仅展示所选时间范围内已记录的体重，不会修改打卡数据</Text>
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
      color: colors.textPrimary,
    },
    subtitle: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    rangeRow: {
      marginTop: 16,
      flexDirection: 'row',
      gap: 8,
    },
    rangeTab: {
      flex: 1,
    },
    rangePill: {
      height: 40,
    },
    // 缩放走原生驱动、背景色走 JS 驱动，分属嵌套视图避免 Android 动画冲突崩溃
    rangePillFill: {
      flex: 1,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rangeText: {
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '500',
    },
    rangeMark: {
      position: 'absolute',
      bottom: 4,
      width: 12,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.accent,
    },
    latestRow: {
      marginTop: 16,
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
    },
    caption: {
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    latestValue: {
      marginTop: 2,
      fontSize: 28,
      lineHeight: 34,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    latestUnit: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textMuted,
    },
    changeBox: {
      alignItems: 'flex-end',
    },
    changeCaption: {
      fontSize: 12,
      lineHeight: 16,
      color: colors.textMuted,
    },
    changeValue: {
      marginTop: 2,
      fontSize: 15,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    statsRow: {
      marginTop: 16,
      borderRadius: 12,
      flexDirection: 'row',
      backgroundColor: colors.inputBackground,
    },
    stat: {
      flex: 1,
      paddingHorizontal: 12,
      paddingVertical: 12,
    },
    statDivider: {
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: colors.border,
    },
    statLabel: {
      fontSize: 12,
      lineHeight: 16,
      color: colors.textMuted,
    },
    statValue: {
      marginTop: 2,
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    chartCaption: {
      marginTop: 16,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    chart: {
      marginTop: 4,
      height: CHART_HEIGHT,
      width: '100%',
    },
    emptyBox: {
      marginTop: 16,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: colors.inputBackground,
    },
    emptyTitle: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    emptyText: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
    disclaimer: {
      marginTop: 12,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textMuted,
    },
  });
}
