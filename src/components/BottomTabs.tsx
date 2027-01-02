// 底部栏目组件：渲染“主页 / 饮食 / 食物 / 计算 / 我的”五个带图标与文字的栏目入口，在 UI 线程跟随栏目滑动进度平滑过渡图标高亮、缩放与文字颜色，提供按压反馈并在“我的”上显示更新角标；不负责栏目内容与记录数据。
import { useEffect, useMemo } from 'react';
import { Animated as RNAnimated, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolateColor,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MOTION, usePressScaleValue, useReduceMotion } from '../motion';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';
import { TabIcon } from './TabIcon';

export type TabKey = 'home' | 'diet' | 'food' | 'calc' | 'mine';

export const TAB_ORDER: TabKey[] = ['home', 'diet', 'food', 'calc', 'mine'];

const TAB_LABELS: Record<TabKey, string> = {
  home: '主页',
  diet: '饮食',
  food: '食物',
  calc: '计算',
  mine: '我的',
};

const TAB_POSITION_EASING = Easing.bezier(0.23, 1, 0.32, 1);
const TAB_ICON_ACTIVE_SCALE = 1.1;
// 单帧页面位置跳变超过该阈值时视为点击栏目直接跳页，为底部高亮补一段平滑过渡
const TAB_POSITION_JUMP = 0.75;

type BottomTabsProps = {
  activeTab: TabKey;
  position: SharedValue<number>;
  updateBadge?: boolean;
  onChange: (tab: TabKey) => void;
};

type BottomTabItemProps = {
  tabKey: TabKey;
  index: number;
  label: string;
  active: boolean;
  badge: boolean;
  position: SharedValue<number>;
  mutedColor: string;
  accentColor: string;
  reduceMotion: boolean;
  styles: ReturnType<typeof createStyles>;
  onPress: () => void;
};

function BottomTabItem({
  tabKey,
  index,
  label,
  active,
  badge,
  position,
  mutedColor,
  accentColor,
  reduceMotion,
  styles,
  onPress,
}: BottomTabItemProps) {
  const { scale: pressScale, onPressIn, onPressOut } = usePressScaleValue(0.98, reduceMotion);

  const iconScaleStyle = useAnimatedStyle(() => {
    const distance = Math.abs(position.get() - index);
    const focus = distance >= 1 ? 0 : 1 - distance;
    return {
      transform: [{ scale: 1 + (TAB_ICON_ACTIVE_SCALE - 1) * focus }],
    };
  }, [index, position]);

  const iconOverlayStyle = useAnimatedStyle(() => {
    const distance = Math.abs(position.get() - index);
    return { opacity: distance >= 1 ? 0 : 1 - distance };
  }, [index, position]);

  const labelStyle = useAnimatedStyle(() => {
    const distance = Math.abs(position.get() - index);
    const focus = distance >= 1 ? 0 : 1 - distance;
    return {
      color: interpolateColor(focus, [0, 1], [mutedColor, accentColor]),
    };
  }, [accentColor, index, mutedColor, position]);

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
      <RNAnimated.View style={[styles.tabContent, { transform: [{ scale: pressScale }] }]}>
        <View style={styles.iconWrap}>
          <Animated.View
            testID={`tab-icon-scale-${tabKey}`}
            style={[styles.iconStack, iconScaleStyle]}
          >
            <TabIcon name={tabKey} color={mutedColor} size={22} />
            <Animated.View
              testID={`tab-icon-active-${tabKey}`}
              pointerEvents="none"
              style={[styles.iconOverlay, iconOverlayStyle]}
            >
              <TabIcon
                name={tabKey}
                color={accentColor}
                size={22}
                testID={`tab-icon-active-svg-${tabKey}`}
              />
            </Animated.View>
          </Animated.View>
          {badge ? <View testID={`tab-${tabKey}-badge`} style={styles.badge} /> : null}
        </View>
        <Animated.Text testID={`tab-label-${tabKey}`} style={[styles.label, labelStyle]}>
          {label}
        </Animated.Text>
      </RNAnimated.View>
    </Pressable>
  );
}

export function BottomTabs({
  activeTab,
  position,
  updateBadge = false,
  onChange,
}: BottomTabsProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  const activeIndex = TAB_ORDER.indexOf(activeTab);
  const displayPosition = useSharedValue(activeIndex);

  // 拖动与松手落定时直接跟随分页共享位置；点击底部栏目导致位置瞬间跳页时平滑过渡到底部高亮
  useAnimatedReaction(
    () => position.get(),
    (current, previous) => {
      if (previous === null || reduceMotion || Math.abs(current - previous) <= TAB_POSITION_JUMP) {
        displayPosition.set(current);
        return;
      }
      displayPosition.set(
        withTiming(current, {
          duration: MOTION.pageSettle,
          easing: TAB_POSITION_EASING,
        }),
      );
    },
    [position, reduceMotion],
  );

  useEffect(() => {
    if (!reduceMotion) return;
    cancelAnimation(displayPosition);
    displayPosition.set(activeIndex);
  }, [activeIndex, displayPosition, reduceMotion]);

  return (
    <View
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, 4) }]}
      accessibilityRole="tablist"
    >
      <View style={styles.tabRow}>
        {TAB_ORDER.map((tabKey, index) => (
          <BottomTabItem
            key={tabKey}
            index={index}
            tabKey={tabKey}
            label={TAB_LABELS[tabKey]}
            active={tabKey === activeTab}
            badge={tabKey === 'mine' && updateBadge}
            position={displayPosition}
            mutedColor={colors.textMuted}
            accentColor={colors.accent}
            reduceMotion={reduceMotion}
            styles={styles}
            onPress={() => onChange(tabKey)}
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
      paddingTop: 4,
    },
    tabRow: {
      flexDirection: 'row',
    },
    tab: {
      flex: 1,
      minHeight: 48,
      marginHorizontal: 4,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tabContent: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    iconWrap: {
      width: 22,
      height: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconStack: {
      width: 22,
      height: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
      position: 'absolute',
      top: -1,
      right: -6,
      width: 9,
      height: 9,
      borderRadius: 4.5,
      borderWidth: 1.5,
      borderColor: colors.surface,
      backgroundColor: colors.accent,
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
  });
}
