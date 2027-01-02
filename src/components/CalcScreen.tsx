// 计算栏目页面：顶部按钮切换体重趋势、每日营养素与 BMI 计算三个功能，仅显示当前功能并在键盘弹出时将聚焦输入框滚入可见区域；不读写存储，也不修改打卡记录。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import type { LatestWeight } from '../bmi';
import { EASE_OUT, MOTION, useAnimatedValue, usePressScaleValue, useReduceMotion } from '../motion';
import type { RecordsMap } from '../records';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';
import { BmiCalculator } from './BmiCalculator';
import { MacroCalculator } from './MacroCalculator';
import { WeightTrend } from './WeightTrend';

type CalcFeature = 'trend' | 'macro' | 'bmi';

const CALC_FEATURES: { key: CalcFeature; label: string }[] = [
  { key: 'trend', label: '体重趋势' },
  { key: 'macro', label: '每日营养素' },
  { key: 'bmi', label: 'BMI 计算' },
];

type CalcScreenProps = {
  records: RecordsMap;
  latestWeight?: LatestWeight;
  today: string;
  todayWeight?: number;
};

type CalcStyles = ReturnType<typeof createStyles>;

type CalcFeatureTabProps = {
  feature: { key: CalcFeature; label: string };
  selected: boolean;
  reduceMotion: boolean;
  colors: ThemeColors;
  styles: CalcStyles;
  onPress: () => void;
};

function CalcFeatureTab({
  feature,
  selected,
  reduceMotion,
  colors,
  styles,
  onPress,
}: CalcFeatureTabProps) {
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
      testID={`calc-feature-${feature.key}`}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      aria-selected={selected}
      accessibilityLabel={feature.label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={styles.featureTab}
    >
      <Animated.View style={[styles.featurePill, { transform: [{ scale }] }]}>
        <Animated.View style={[styles.featurePillFill, { backgroundColor }]}>
          <Animated.Text style={[styles.featureText, { color }]}>{feature.label}</Animated.Text>
          <Animated.View style={[styles.featureMark, { opacity: selection }]} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

export function CalcScreen({ records, latestWeight, today, todayWeight }: CalcScreenProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const [activeFeature, setActiveFeature] = useState<CalcFeature>('trend');
  const scrollRef = useRef<ScrollViewInstance>(null);
  const contentRef = useRef<ViewInstance>(null);
  const focusedInputRef = useRef<TextInputInstance | null>(null);
  const viewportHeightRef = useRef(0);
  const scrollOffsetRef = useRef(0);

  const scrollInputIntoView = useCallback(() => {
    if (Platform.OS === 'web') return;
    const input = focusedInputRef.current;
    const content = contentRef.current;
    const scroll = scrollRef.current;
    if (!input || !content || !scroll) return;
    input.measureLayout(content, (_left, top, _width, height) => {
      const viewportHeight = viewportHeightRef.current;
      if (viewportHeight <= 0) return;
      const margin = 12;
      const offset = scrollOffsetRef.current;
      const inputBottom = top + height;
      const visibleBottom = offset + viewportHeight - margin;
      const visibleTop = offset + margin;
      if (inputBottom > visibleBottom) {
        scroll.scrollTo({ y: offset + inputBottom - visibleBottom, animated: true });
      } else if (top < visibleTop) {
        scroll.scrollTo({ y: Math.max(0, top - margin), animated: true });
      }
    });
  }, []);

  const handleInputFocus = useCallback(
    (input: TextInputInstance) => {
      focusedInputRef.current = input;
      if (Platform.OS !== 'web') requestAnimationFrame(scrollInputIntoView);
    },
    [scrollInputIntoView],
  );

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
  }, []);

  // 键盘弹出或收起会改变滚动区域高度，布局更新后重新把聚焦输入框滚入可见区
  const handleScrollLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextHeight = event.nativeEvent.layout.height;
      const previousHeight = viewportHeightRef.current;
      viewportHeightRef.current = nextHeight;
      if (Platform.OS !== 'web' && previousHeight > 0 && nextHeight !== previousHeight) {
        requestAnimationFrame(scrollInputIntoView);
      }
    },
    [scrollInputIntoView],
  );

  const handleFeatureChange = useCallback(
    (next: CalcFeature) => {
      if (next === activeFeature) return;
      Keyboard.dismiss();
      focusedInputRef.current = null;
      scrollOffsetRef.current = 0;
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      setActiveFeature(next);
    },
    [activeFeature],
  );

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      requestAnimationFrame(scrollInputIntoView);
    });
    return () => subscription.remove();
  }, [scrollInputIntoView]);

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.featureBar}
        contentContainerStyle={styles.featureRow}
        accessibilityRole="tablist"
        testID="calc-feature-bar"
      >
        {CALC_FEATURES.map((feature) => (
          <CalcFeatureTab
            key={feature.key}
            feature={feature}
            selected={feature.key === activeFeature}
            reduceMotion={reduceMotion}
            colors={colors}
            styles={styles}
            onPress={() => handleFeatureChange(feature.key)}
          />
        ))}
      </ScrollView>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        onLayout={handleScrollLayout}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        <View ref={contentRef}>
          <View style={activeFeature !== 'trend' && styles.hidden}>
            <WeightTrend records={records} today={today} />
          </View>
          <View style={activeFeature !== 'macro' && styles.hidden}>
            <MacroCalculator today={today} todayWeight={todayWeight} onInputFocus={handleInputFocus} />
          </View>
          <View style={activeFeature !== 'bmi' && styles.hidden}>
            <BmiCalculator latestWeight={latestWeight} onInputFocus={handleInputFocus} />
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
    featureBar: {
      flexGrow: 0,
      marginBottom: 12,
    },
    featureRow: {
      flexGrow: 1,
      gap: 8,
    },
    featureTab: {
      flexGrow: 1,
      flexBasis: 0,
      minWidth: 96,
      height: 44,
    },
    featurePill: {
      flex: 1,
    },
    // 缩放走原生驱动、背景色走 JS 驱动，分属嵌套视图避免 Android 动画冲突崩溃
    featurePillFill: {
      flex: 1,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    featureText: {
      fontSize: 14,
      lineHeight: 19,
      fontWeight: '500',
    },
    featureMark: {
      position: 'absolute',
      bottom: 5,
      width: 12,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.accent,
    },
    scroll: {
      flex: 1,
    },
    content: {
      paddingBottom: 16,
    },
    hidden: {
      display: 'none',
    },
  });
}
