// 栏目顶部功能切换条：横向排列功能按钮并动画展示选中态，支持按压缩放与减弱动效；仅负责展示按钮与分发选中的功能键，不读写业务数据。
import { useEffect, useMemo } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet } from 'react-native';
import {
  EASE_OUT,
  MOTION,
  useAnimatedValue,
  usePressScaleValue,
  useReduceMotion,
} from '../motion';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

export type FeatureTabItem<K extends string> = { key: K; label: string };

type FeatureTabBarProps<K extends string> = {
  items: readonly FeatureTabItem<K>[];
  activeKey: K;
  onChange: (key: K) => void;
  testIDPrefix: string;
  testID?: string;
};

type FeatureTabBarStyles = ReturnType<typeof createStyles>;

type FeatureTabProps = {
  testID: string;
  label: string;
  selected: boolean;
  reduceMotion: boolean;
  colors: ThemeColors;
  styles: FeatureTabBarStyles;
  onPress: () => void;
};

function FeatureTab({
  testID,
  label,
  selected,
  reduceMotion,
  colors,
  styles,
  onPress,
}: FeatureTabProps) {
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
      testID={testID}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      aria-selected={selected}
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={styles.tab}
    >
      <Animated.View style={[styles.pill, { transform: [{ scale }] }]}>
        <Animated.View style={[styles.pillFill, { backgroundColor }]}>
          <Animated.Text style={[styles.text, { color }]}>{label}</Animated.Text>
          <Animated.View style={[styles.mark, { opacity: selection }]} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

export function FeatureTabBar<K extends string>({
  items,
  activeKey,
  onChange,
  testIDPrefix,
  testID,
}: FeatureTabBarProps<K>) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bar}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist"
      testID={testID}
    >
      {items.map((item) => (
        <FeatureTab
          key={item.key}
          testID={`${testIDPrefix}-${item.key}`}
          label={item.label}
          selected={item.key === activeKey}
          reduceMotion={reduceMotion}
          colors={colors}
          styles={styles}
          onPress={() => onChange(item.key)}
        />
      ))}
    </ScrollView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    bar: {
      flexGrow: 0,
      marginBottom: 12,
    },
    row: {
      flexGrow: 1,
      gap: 8,
    },
    tab: {
      flexGrow: 1,
      flexBasis: 0,
      minWidth: 96,
      height: 44,
    },
    pill: {
      flex: 1,
    },
    // 缩放走原生驱动、背景色走 JS 驱动，分属嵌套视图避免 Android 动画冲突崩溃
    pillFill: {
      flex: 1,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    text: {
      fontSize: 14,
      lineHeight: 19,
      fontWeight: '500',
    },
    mark: {
      position: 'absolute',
      bottom: 5,
      width: 12,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.accent,
    },
  });
}
