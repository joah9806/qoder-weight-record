// 计算栏目页面：统一滚动承载 BMI 计算、每日营养素与体重趋势，并在键盘弹出时将聚焦输入框滚入可见区域；不读写存储，也不修改打卡记录。
import { useCallback, useEffect, useRef } from 'react';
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
import { BmiCalculator } from './BmiCalculator';
import { MacroCalculator } from './MacroCalculator';
import { WeightTrend } from './WeightTrend';

type CalcScreenProps = {
  records: RecordsMap;
  latestWeight?: LatestWeight;
  today: string;
  todayWeight?: number;
};

export function CalcScreen({ records, latestWeight, today, todayWeight }: CalcScreenProps) {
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

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      requestAnimationFrame(scrollInputIntoView);
    });
    return () => subscription.remove();
  }, [scrollInputIntoView]);

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.root}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
      onLayout={handleScrollLayout}
      onScroll={handleScroll}
      scrollEventThrottle={16}
    >
      <View ref={contentRef} style={styles.content}>
        <BmiCalculator latestWeight={latestWeight} onInputFocus={handleInputFocus} />
        <MacroCalculator today={today} todayWeight={todayWeight} onInputFocus={handleInputFocus} />
        <WeightTrend records={records} today={today} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    gap: 16,
    paddingBottom: 16,
  },
});
