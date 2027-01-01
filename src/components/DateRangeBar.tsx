// 日期范围入口：展示主页或饮食页当前选择的日期范围并提供打开设置面板的入口；不读写存储。
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRangeSummary, type DateRangeSelection } from '../dateRange';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type DateRangeBarProps = {
  selection: DateRangeSelection;
  onPress: () => void;
  testIDPrefix?: string;
};

export function DateRangeBar({
  selection,
  onPress,
  testIDPrefix = 'home-range',
}: DateRangeBarProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const summary = formatRangeSummary(selection);

  return (
    <Pressable
      testID={`${testIDPrefix}-trigger`}
      accessibilityRole="button"
      accessibilityLabel={`日期范围，当前${summary}`}
      accessibilityHint="打开日期范围设置"
      onPress={onPress}
      style={({ pressed }) => [styles.bar, pressed && styles.barPressed]}
    >
      <View style={styles.left}>
        <Text style={styles.caption}>日期范围</Text>
        <Text testID={`${testIDPrefix}-value`} style={styles.value} numberOfLines={1}>
          {summary}
        </Text>
      </View>
      <Text style={styles.action}>更改</Text>
    </Pressable>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    bar: {
      marginTop: 8,
      height: 54,
      paddingHorizontal: 16,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    barPressed: {
      backgroundColor: colors.headerSurface,
    },
    left: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
    },
    caption: {
      fontSize: 11,
      lineHeight: 14,
      fontWeight: '500',
      color: colors.textMuted,
    },
    value: {
      marginTop: 1,
      fontSize: 14,
      lineHeight: 18,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    action: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '500',
      color: colors.accent,
    },
  });
}
