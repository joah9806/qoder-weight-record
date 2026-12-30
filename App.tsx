// 应用入口模块：加载本地记录与主页日期范围，维护“今天”滚动更新，组合主页打卡表格与日期范围入口、计算栏目（体重趋势、每日营养素与 BMI 计算）与弹窗。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { LatestWeight } from './src/bmi';
import { BottomTabs, type TabKey } from './src/components/BottomTabs';
import { CalcScreen } from './src/components/CalcScreen';
import { DateRangeBar } from './src/components/DateRangeBar';
import { DateRangeModal } from './src/components/DateRangeModal';
import { RecordTable } from './src/components/RecordTable';
import { WeightModal } from './src/components/WeightModal';
import { RECENT_DAYS } from './src/config';
import {
  DEFAULT_HOME_RANGE,
  resolveHomeDateKeys,
  type DateRangeSelection,
} from './src/dateRange';
import {
  type CheckField,
  type RecordsMap,
  buildRecentDateKeys,
  formatShortDate,
  setWeight,
  todayKey,
  toggleCheck,
} from './src/records';
import { loadHomeRange, loadRecords, saveHomeRange, saveRecords } from './src/storage';
import type { ThemeColors } from './src/theme';
import { useTheme } from './src/useTheme';

export default function App() {
  const { scheme, colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [records, setRecords] = useState<RecordsMap>({});
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [today, setToday] = useState(() => todayKey());
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [range, setRange] = useState<DateRangeSelection>(DEFAULT_HOME_RANGE);
  const [rangeModalVisible, setRangeModalVisible] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const loadedRef = useRef(false);
  const rangeTouchedRef = useRef(false);

  const dateKeys = useMemo(
    () => resolveHomeDateKeys(range, today, records),
    [range, today, records],
  );

  // BMI 自动带入的体重始终回看最近 RECENT_DAYS 天，不随主页显示范围变化
  const bmiWindowDateKeys = useMemo(() => buildRecentDateKeys(today, RECENT_DAYS), [today]);

  const latestWeight = useMemo<LatestWeight | undefined>(() => {
    for (const dateKey of bmiWindowDateKeys) {
      const weight = records[dateKey]?.weight;
      if (weight !== undefined) return { weight, dateKey };
    }
    return undefined;
  }, [bmiWindowDateKeys, records]);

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

  useEffect(() => {
    let cancelled = false;
    loadHomeRange().then((stored) => {
      if (cancelled || rangeTouchedRef.current) return;
      setRange(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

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

  // 键盘弹出时隐藏底部栏目栏，把高度让给输入区域
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSubscription = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const handleToggle = useCallback((dateKey: string, field: CheckField) => {
    setRecords((prev) => toggleCheck(prev, dateKey, field));
  }, []);

  const closeModal = useCallback(() => setEditingDate(null), []);

  const closeRangeModal = useCallback(() => setRangeModalVisible(false), []);

  const applyRange = useCallback((next: DateRangeSelection) => {
    rangeTouchedRef.current = true;
    setRange(next);
    void saveHomeRange(next);
    setRangeModalVisible(false);
  }, []);

  return (
    <SafeAreaProvider>
      <SafeAreaView testID="app-root" style={styles.safeArea} edges={['top']}>
        <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
        <KeyboardAvoidingView
          style={styles.content}
          behavior="padding"
          enabled={editingDate === null && !rangeModalVisible}
        >
          <View style={[styles.page, activeTab !== 'home' && styles.hidden]}>
            <RecordTable
              dateKeys={dateKeys}
              records={records}
              today={today}
              editingDate={editingDate}
              onToggle={handleToggle}
              onEditWeight={setEditingDate}
            />
            <DateRangeBar selection={range} onPress={() => setRangeModalVisible(true)} />
          </View>
          <View style={[styles.page, activeTab !== 'calc' && styles.hidden]}>
            <CalcScreen
              records={records}
              latestWeight={latestWeight}
              today={today}
              todayWeight={records[today]?.weight}
            />
          </View>
          {keyboardVisible ? null : <BottomTabs activeTab={activeTab} onChange={setActiveTab} />}
        </KeyboardAvoidingView>
        {rangeModalVisible ? (
          <DateRangeModal
            selection={range}
            today={today}
            records={records}
            onCancel={closeRangeModal}
            onApply={applyRange}
          />
        ) : null}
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

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flex: 1,
    },
    page: {
      flex: 1,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    hidden: {
      display: 'none',
    },
  });
}
