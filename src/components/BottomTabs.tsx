// 底部栏目组件：渲染“主页 / 计算”两个栏目入口并反馈当前选中项；不负责栏目内容与记录数据。
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

export type TabKey = 'home' | 'calc';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'home', label: '主页' },
  { key: 'calc', label: '计算' },
];

type BottomTabsProps = {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
};

export function BottomTabs({ activeTab, onChange }: BottomTabsProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, 4) }]}
      accessibilityRole="tablist"
    >
      {TABS.map((tab) => {
        const active = tab.key === activeTab;
        return (
          <Pressable
            key={tab.key}
            testID={`tab-${tab.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            aria-selected={active}
            accessibilityLabel={tab.label}
            onPress={() => onChange(tab.key)}
            style={styles.tab}
          >
            <View style={[styles.indicator, active && styles.indicatorActive]} />
            <Text style={[styles.label, active && styles.labelActive]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      paddingTop: 6,
    },
    tab: {
      flex: 1,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: 4,
      paddingBottom: 8,
    },
    indicator: {
      width: 18,
      height: 3,
      borderRadius: 2,
      marginBottom: 6,
      backgroundColor: 'transparent',
    },
    indicatorActive: {
      backgroundColor: colors.accent,
    },
    label: {
      fontSize: 13,
      lineHeight: 17,
      fontWeight: '500',
      color: colors.textMuted,
    },
    labelActive: {
      color: colors.accent,
      fontWeight: '700',
    },
  });
}
