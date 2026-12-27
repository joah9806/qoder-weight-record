// 应用入口模块：加载本地记录，组合最近 30 天打卡表格与体重输入弹窗；不包含表格与弹窗的内部实现。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { RecordTable } from './src/components/RecordTable';
import { WeightModal } from './src/components/WeightModal';
import { RECENT_DAYS } from './src/config';
import {
  type CheckField,
  type RecordsMap,
  buildRecentDateKeys,
  formatShortDate,
  setWeight,
  todayKey,
  toggleCheck,
} from './src/records';
import { loadRecords, saveRecords } from './src/storage';
import { colors } from './src/theme';

export default function App() {
  const [records, setRecords] = useState<RecordsMap>({});
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [today, setToday] = useState(() => todayKey());
  const loadedRef = useRef(false);

  const dateKeys = useMemo(() => buildRecentDateKeys(today, RECENT_DAYS), [today]);

  useEffect(() => {
    let cancelled = false;
    loadRecords().then((stored) => {
      if (cancelled) return;
      loadedRef.current = true;
      setRecords(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loadedRef.current) {
      void saveRecords(records);
    }
  }, [records]);

  // 跨过零点或从后台回到前台时刷新"今天"，表格顶部自动出现新一天的空行
  useEffect(() => {
    const refreshToday = () => {
      const next = todayKey();
      setToday((prev) => (prev === next ? prev : next));
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshToday();
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleNextMidnight = () => {
      const now = new Date();
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
      timer = setTimeout(() => {
        refreshToday();
        scheduleNextMidnight();
      }, nextMidnight.getTime() - now.getTime());
    };
    scheduleNextMidnight();
    return () => {
      subscription.remove();
      if (timer) clearTimeout(timer);
    };
  }, []);

  const handleToggle = useCallback((dateKey: string, field: CheckField) => {
    setRecords((prev) => toggleCheck(prev, dateKey, field));
  }, []);

  const closeModal = useCallback(() => setEditingDate(null), []);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <StatusBar style="light" />
        <View style={styles.page}>
          <RecordTable
            dateKeys={dateKeys}
            records={records}
            today={today}
            onToggle={handleToggle}
            onEditWeight={setEditingDate}
          />
        </View>
        {editingDate !== null ? (
          <WeightModal
            key={editingDate}
            dateLabel={formatShortDate(editingDate)}
            initialWeight={records[editingDate]?.weight}
            onCancel={closeModal}
            onSave={(weight) => {
              setRecords((prev) => setWeight(prev, editingDate, weight));
              closeModal();
            }}
            onClear={() => {
              setRecords((prev) => setWeight(prev, editingDate, null));
              closeModal();
            }}
          />
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  page: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
