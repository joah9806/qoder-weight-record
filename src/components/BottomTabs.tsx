// 底部栏目组件：渲染“主页 / 计算”两个栏目入口，以滑动指示条反馈当前选中项并提供按压反馈；不负责栏目内容与记录数据。
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  usePressScaleValue,
  useReduceMotion,
} from '../motion';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

export type TabKey = 'home' | 'calc';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'home', label: '主页' },
  { key: 'calc', label: '计算' },
];

const INDICATOR_WIDTH = 18;

type BottomTabsProps = {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
};

type BottomTabItemProps = {
  tabKey: TabKey;
  label: string;
  active: boolean;
  reduceMotion: boolean;
  styles: ReturnType<typeof createStyles>;
  onPress: () => void;
};

function BottomTabItem({ tabKey, label, active, reduceMotion, styles, onPress }: BottomTabItemProps) {
  const { scale, onPressIn, onPressOut } = usePressScaleValue(0.98, reduceMotion);
  return (
    <Pressable
      testID={`tab-${tabKey}`}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      aria-selected={active}
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Text style={[styles.label, active && styles.labelActive]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

export function BottomTabs({ activeTab, onChange }: BottomTabsProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const [containerWidth, setContainerWidth] = useState(0);
  const indicatorX = useAnimatedValue(0);
  const indicatorOpacity = useAnimatedValue(0);
  const positionedRef = useRef(false);

  const activeIndex = Math.max(
    0,
    TABS.findIndex((tab) => tab.key === activeTab),
  );
  const itemWidth = containerWidth > 0 ? containerWidth / TABS.length : 0;
  const targetX = itemWidth > 0 ? activeIndex * itemWidth + (itemWidth - INDICATOR_WIDTH) / 2 : 0;

  useEffect(
    () => () => {
      indicatorX.stopAnimation();
      indicatorOpacity.stopAnimation();
    },
    [indicatorOpacity, indicatorX],
  );

  useEffect(() => {
    if (itemWidth <= 0) return;
    if (!positionedRef.current) {
      positionedRef.current = true;
      indicatorX.setValue(targetX);
      if (reduceMotion) {
        indicatorOpacity.setValue(1);
      } else {
        Animated.timing(indicatorOpacity, {
          toValue: 1,
          duration: MOTION.state,
          easing: EASE_OUT,
          useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
      }
      return;
    }
    indicatorX.stopAnimation();
    if (reduceMotion) {
      indicatorX.setValue(targetX);
      return;
    }
    Animated.timing(indicatorX, {
      toValue: targetX,
      duration: MOTION.indicator,
      easing: EASE_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [indicatorOpacity, indicatorX, itemWidth, reduceMotion, targetX]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    setContainerWidth((prev) => (prev === nextWidth ? prev : nextWidth));
  };

  return (
    <View
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, 4) }]}
      accessibilityRole="tablist"
      onLayout={handleLayout}
    >
      <View style={styles.indicatorTrack} pointerEvents="none">
        <Animated.View
          testID="tab-indicator"
          style={[
            styles.indicator,
            { opacity: indicatorOpacity, transform: [{ translateX: indicatorX }] },
          ]}
        />
      </View>
      <View style={styles.tabRow}>
        {TABS.map((tab) => (
          <BottomTabItem
            key={tab.key}
            tabKey={tab.key}
            label={tab.label}
            active={tab.key === activeTab}
            reduceMotion={reduceMotion}
            styles={styles}
            onPress={() => onChange(tab.key)}
          />
        ))}
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      backgroundColor: colors.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      paddingTop: 6,
    },
    indicatorTrack: {
      height: 3,
      marginBottom: 6,
    },
    indicator: {
      position: 'absolute',
      left: 0,
      top: 0,
      width: INDICATOR_WIDTH,
      height: 3,
      borderRadius: 2,
      backgroundColor: colors.accent,
    },
    tabRow: {
      flexDirection: 'row',
    },
    tab: {
      flex: 1,
      minHeight: 44,
      marginHorizontal: 8,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tabPressed: {
      backgroundColor: colors.headerSurface,
    },
    label: {
      fontSize: 13,
      lineHeight: 17,
      fontWeight: '500',
      color: colors.textMuted,
    },
    labelActive: {
      color: colors.accent,
    },
  });
}
