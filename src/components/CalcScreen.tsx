// 计算栏目页面：顶部按钮切换体重趋势、每日营养素与 BMI 计算三个功能，仅显示当前功能并在键盘弹出时将聚焦输入框滚入可见区域；不读写存储，也不修改打卡记录。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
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
import type { RecordsMap } from '../records';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';
import { BmiCalculator } from './BmiCalculator';
import { FeatureTabBar } from './FeatureTabBar';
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
  dataVersion?: number;
};

export function CalcScreen({
  records,
  latestWeight,
  today,
  todayWeight,
  dataVersion = 0,
}: CalcScreenProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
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
      <FeatureTabBar
        items={CALC_FEATURES}
        activeKey={activeFeature}
        onChange={handleFeatureChange}
        testIDPrefix="calc-feature"
        testID="calc-feature-bar"
      />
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
            <MacroCalculator
              key={`macro-${dataVersion}`}
              todayWeight={todayWeight}
              onInputFocus={handleInputFocus}
            />
          </View>
          <View style={activeFeature !== 'bmi' && styles.hidden}>
            <BmiCalculator
              key={`bmi-${dataVersion}`}
              latestWeight={latestWeight}
              onInputFocus={handleInputFocus}
            />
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
      paddingBottom: 16,
    },
    hidden: {
      display: 'none',
    },
  });
}
