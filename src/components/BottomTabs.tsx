// 底部栏目组件：渲染“主页 / 饮食 / 食物 / 计算 / 我的”五个带图标的栏目入口，通过颜色反馈当前选中项、提供按压反馈并在“我的”上显示更新角标；不负责栏目内容与记录数据。
import { useMemo } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePressScaleValue, useReduceMotion } from '../motion';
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

type BottomTabsProps = {
  activeTab: TabKey;
  updateBadge?: boolean;
  onChange: (tab: TabKey) => void;
};

type BottomTabItemProps = {
  tabKey: TabKey;
  label: string;
  active: boolean;
  badge: boolean;
  iconColor: string;
  reduceMotion: boolean;
  styles: ReturnType<typeof createStyles>;
  onPress: () => void;
};

function BottomTabItem({
  tabKey,
  label,
  active,
  badge,
  iconColor,
  reduceMotion,
  styles,
  onPress,
}: BottomTabItemProps) {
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
      <Animated.View style={[styles.tabContent, { transform: [{ scale }] }]}>
        <View style={styles.iconWrap}>
          <TabIcon name={tabKey} color={iconColor} size={22} />
          {badge ? <View testID={`tab-${tabKey}-badge`} style={styles.badge} /> : null}
        </View>
        <Text style={[styles.label, active && styles.labelActive]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

export function BottomTabs({ activeTab, updateBadge = false, onChange }: BottomTabsProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();

  return (
    <View
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, 4) }]}
      accessibilityRole="tablist"
    >
      <View style={styles.tabRow}>
        {TAB_ORDER.map((tabKey) => (
          <BottomTabItem
            key={tabKey}
            tabKey={tabKey}
            label={TAB_LABELS[tabKey]}
            active={tabKey === activeTab}
            badge={tabKey === 'mine' && updateBadge}
            iconColor={tabKey === activeTab ? colors.accent : colors.textMuted}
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
    labelActive: {
      color: colors.accent,
    },
  });
}
