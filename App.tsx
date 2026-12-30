// 应用入口模块：加载本地记录，维护“今天”滚动更新，组合主页打卡表格、计算栏目（体重趋势、每日营养素与 BMI 计算）与体重弹窗。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { LatestWeight } from './src/bmi';
import { BottomTabs, type TabKey } from './src/components/BottomTabs';
import { CalcScreen } from './src/components/CalcScreen';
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
import type { ThemeColors } from './src/theme';
import { useTheme } from './src/useTheme';

export default function App() {
  const { scheme, colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [records, setRecords] = useState<RecordsMap>({});
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [today, setToday] = useState(() => todayKey());
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const loadedRef = useRef(false);

  const dateKeys = useMemo(() => buildRecentDateKeys(today, RECENT_DAYS), [today]);

  const latestWeight = useMemo<LatestWeight | undefined>(() => {
    for (const dateKey of dateKeys) {
      const weight = records[dateKey]?.weight;
      if (weight !== undefined) return { weight, dateKey };
    }
    return undefined;
  }, [dateKeys, records]);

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

  return (
    <SafeAreaProvider>
      <SafeAreaView testID="app-root" style={styles.safeArea} edges={['top']}>
        <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
        <KeyboardAvoidingView
          style={styles.content}
          behavior="padding"
          enabled={editingDate === null}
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
