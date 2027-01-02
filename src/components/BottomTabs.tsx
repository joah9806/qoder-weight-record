// 底部栏目组件：渲染“主页 / 饮食 / 食物 / 计算 / 我的”五个带图标的栏目入口，通过颜色反馈当前选中项并提供按压反馈；不负责栏目内容与记录数据。
import { useMemo } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePressScaleValue, useReduceMotion } from '../motion';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';
import { TabIcon } from './TabIcon';

export type TabKey = 'home' | 'diet' | 'food' | 'calc' | 'mine';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'home', label: '主页' },
  { key: 'diet', label: '饮食' },
  { key: 'food', label: '食物' },
  { key: 'calc', label: '计算' },
  { key: 'mine', label: '我的' },
];

type BottomTabsProps = {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
};

type BottomTabItemProps = {
  tabKey: TabKey;
  label: string;
  active: boolean;
  iconColor: string;
  reduceMotion: boolean;
  styles: ReturnType<typeof createStyles>;
  onPress: () => void;
};

function BottomTabItem({
  tabKey,
  label,
  active,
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
        <TabIcon name={tabKey} color={iconColor} size={22} />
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

  return (
    <View
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, 4) }]}
      accessibilityRole="tablist"
    >
      <View style={styles.tabRow}>
        {TABS.map((tab) => (
          <BottomTabItem
            key={tab.key}
            tabKey={tab.key}
            label={tab.label}
            active={tab.key === activeTab}
            iconColor={tab.key === activeTab ? colors.accent : colors.textMuted}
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
