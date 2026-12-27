// 打卡表格组件：渲染日期 × 指标表格并响应单元格点击；只负责展示与回调，不读写存储。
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
import { colors } from '../theme';

type RecordTableProps = {
  dateKeys: string[];
  records: RecordsMap;
  today: string;
  onToggle: (dateKey: string, field: CheckField) => void;
  onEditWeight: (dateKey: string) => void;
};

type RecordRowProps = {
  dateKey: string;
  record?: DailyRecord;
  isToday: boolean;
  onToggle: (dateKey: string, field: CheckField) => void;
  onEditWeight: (dateKey: string) => void;
};

function RecordRow({ dateKey, record, isToday, onToggle, onEditWeight }: RecordRowProps) {
  const label = formatShortDate(dateKey);
  return (
    <View style={styles.row}>
      <View style={[styles.cell, styles.dateCol, styles.dateCell]}>
        <Text style={[styles.dateText, isToday && styles.todayDateText]}>{label}</Text>
      </View>
      <Pressable
        testID={`cell-${dateKey}-weight`}
        accessibilityRole="button"
        accessibilityLabel={`${label} 体重`}
        onPress={() => onEditWeight(dateKey)}
        style={({ pressed }) => [styles.cell, styles.weightCol, pressed && styles.cellPressed]}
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
            onPress={() => onToggle(dateKey, field)}
            style={({ pressed }) => [styles.cell, styles.checkCol, pressed && styles.cellPressed]}
          >
            {checked ? <Text style={styles.checkText}>✓</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function RowSeparator() {
  return <View style={styles.separator} />;
}

export function RecordTable({ dateKeys, records, today, onToggle, onEditWeight }: RecordTableProps) {
  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={[styles.headerText, styles.dateCol, styles.dateCell, styles.dateHeaderText]}>
          日期
        </Text>
        <Text style={[styles.headerText, styles.weightCol]}>体重（斤）</Text>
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
            onToggle={onToggle}
            onEditWeight={onEditWeight}
          />
        )}
        ItemSeparatorComponent={RowSeparator}
        showsVerticalScrollIndicator={false}
        initialNumToRender={20}
      />
    </View>
  );
}

const styles = StyleSheet.create({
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
  cellPressed: {
    backgroundColor: colors.cellPressed,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
});
