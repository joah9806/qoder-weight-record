// 打卡表格组件：渲染日期 × 指标表格并响应单元格交互；当天点按即可修改，历史日期需长按修改；不读写存储。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CHECK_FIELDS,
  CHECK_FIELD_LABELS,
  type CheckField,
  type DailyRecord,
  type RecordsMap,
  formatShortDate,
  formatWeight,
} from '../records';
import type { ThemeColors } from '../theme';
import { useTheme } from '../useTheme';

type RecordTableProps = {
  dateKeys: string[];
  records: RecordsMap;
  today: string;
  onToggle: (dateKey: string, field: CheckField) => void;
  onEditWeight: (dateKey: string) => void;
};

type RecordTableStyles = ReturnType<typeof createStyles>;

type RecordRowProps = {
  dateKey: string;
  record?: DailyRecord;
  isToday: boolean;
  styles: RecordTableStyles;
  onToggle: (dateKey: string, field: CheckField) => void;
  onEditWeight: (dateKey: string) => void;
  onLongPressRequired: () => void;
};

const LONG_PRESS_DELAY_MS = 500;
const HINT_DURATION_MS = 1600;
const HISTORY_HINT = '长按可修改历史记录';

function RecordRow({
  dateKey,
  record,
  isToday,
  styles,
  onToggle,
  onEditWeight,
  onLongPressRequired,
}: RecordRowProps) {
  const label = formatShortDate(dateKey);
  const accessibilityHint = isToday ? undefined : HISTORY_HINT;
  return (
    <View style={styles.row}>
      <View style={[styles.cell, styles.dateCol, styles.dateCell]}>
        <Text style={[styles.dateText, isToday && styles.todayDateText]}>{label}</Text>
      </View>
      <Pressable
        testID={`cell-${dateKey}-weight`}
        accessibilityRole="button"
        accessibilityLabel={`${label} 体重`}
        accessibilityHint={accessibilityHint}
        onPress={() => {
          if (isToday) {
            onEditWeight(dateKey);
          } else {
            onLongPressRequired();
          }
        }}
        onLongPress={isToday ? undefined : () => onEditWeight(dateKey)}
        delayLongPress={LONG_PRESS_DELAY_MS}
        style={[styles.cell, styles.weightCol]}
      >
        <Text style={styles.weightText}>
          {record?.weight === undefined ? '' : formatWeight(record.weight)}
        </Text>
      </Pressable>
      {CHECK_FIELDS.map((field) => {
        const checked = record?.[field] === true;
        return (
          <Pressable
            key={field}
            testID={`cell-${dateKey}-${field}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            accessibilityLabel={`${label} ${CHECK_FIELD_LABELS[field]}`}
            accessibilityHint={accessibilityHint}
            onPress={() => {
              if (isToday) {
                onToggle(dateKey, field);
              } else {
                onLongPressRequired();
              }
            }}
            onLongPress={isToday ? undefined : () => onToggle(dateKey, field)}
            delayLongPress={LONG_PRESS_DELAY_MS}
            style={[styles.cell, styles.checkCol]}
          >
            {checked ? <Text style={styles.checkText}>✓</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function RecordTable({ dateKeys, records, today, onToggle, onEditWeight }: RecordTableProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [hintVisible, setHintVisible] = useState(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const renderSeparator = useCallback(() => <View style={styles.separator} />, [styles]);

  const showLongPressHint = useCallback(() => {
    setHintVisible(true);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHintVisible(false), HINT_DURATION_MS);
  }, []);

  useEffect(
    () => () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
    },
    [],
  );

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={[styles.headerText, styles.dateCol, styles.dateCell, styles.dateHeaderText]}>
            日期
          </Text>
          <Text style={[styles.headerText, styles.weightCol]}>体重</Text>
          {CHECK_FIELDS.map((field) => (
            <Text key={field} style={[styles.headerText, styles.checkCol]}>
              {CHECK_FIELD_LABELS[field]}
            </Text>
          ))}
        </View>
        <FlatList
          data={dateKeys}
          keyExtractor={(item) => item}
          renderItem={({ item }) => (
            <RecordRow
              dateKey={item}
              record={records[item]}
              isToday={item === today}
              styles={styles}
              onToggle={onToggle}
              onEditWeight={onEditWeight}
              onLongPressRequired={showLongPressHint}
            />
          )}
          ItemSeparatorComponent={renderSeparator}
          showsVerticalScrollIndicator={false}
          initialNumToRender={20}
        />
      </View>
      {hintVisible ? (
        <View style={styles.hintWrap} pointerEvents="none">
          <View testID="history-long-press-hint" accessibilityLiveRegion="polite" style={styles.hintPill}>
            <Text style={styles.hintText}>{HISTORY_HINT}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
    },
    card: {
      flex: 1,
      borderRadius: 14,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    headerRow: {
      height: 42,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.headerSurface,
    },
    headerText: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.textMuted,
      textAlign: 'center',
    },
    dateHeaderText: {
      textAlign: 'left',
    },
    row: {
      height: 46,
      flexDirection: 'row',
      alignItems: 'stretch',
    },
    cell: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    dateCol: {
      flex: 1.15,
    },
    weightCol: {
      flex: 1.5,
    },
    checkCol: {
      flex: 1,
    },
    dateCell: {
      alignItems: 'flex-start',
      paddingLeft: 14,
    },
    dateText: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    todayDateText: {
      color: colors.accent,
      fontWeight: '700',
    },
    weightText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    checkText: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.accent,
    },
    separator: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    hintWrap: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 20,
      alignItems: 'center',
    },
    hintPill: {
      borderRadius: 999,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.headerSurface,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    hintText: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.textSecondary,
    },
  });
}
