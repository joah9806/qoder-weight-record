// 应用入口模块：加载本地记录、主页与饮食日期范围、饮食记录及自定义食物库，维护“今天”滚动更新，组合主页打卡表格、饮食 16+8 栏目、食物栏目、计算栏目、“我的”栏目与弹窗，处理栏目左右滑动切换、应用更新状态、饮食餐次向主页三餐的单向同步以及整体导入 / 清空后的状态刷新。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { findLatestWeight } from './src/bmi';
import type { BackupData } from './src/backup';
import { BottomTabs, TAB_ORDER, type TabKey } from './src/components/BottomTabs';
import { CalcScreen } from './src/components/CalcScreen';
import { DateRangeBar } from './src/components/DateRangeBar';
import { DateRangeModal } from './src/components/DateRangeModal';
import { DietScreen } from './src/components/DietScreen';
import { DietTimeModal } from './src/components/DietTimeModal';
import { FoodScreen } from './src/components/FoodScreen';
import { MineScreen } from './src/components/MineScreen';
import { RecordTable } from './src/components/RecordTable';
import { SwipePages } from './src/components/SwipePages';
import { WeightModal } from './src/components/WeightModal';
import {
  DEFAULT_HOME_RANGE,
  findEarliestRecordDate,
  resolveHomeDateKeys,
  type DateRangeSelection,
} from './src/dateRange';
import {
  DEFAULT_DIET_RANGE,
  EMPTY_DIET_DATA,
  findEarliestDietDate,
  getDayWindowStart,
  markHomeMealEaten,
  setDietMealTime,
  setDietWindowStart,
  type DietData,
  type DietMeal,
} from './src/diet';
import {
  addFood,
  createFoodId,
  removeFood,
  updateFood,
  type FoodFields,
  type FoodItem,
} from './src/foods';
import {
  type CheckField,
  type RecordsMap,
  formatShortDate,
  setWeight,
  todayKey,
  toggleCheck,
} from './src/records';
import {
  clearAllData,
  loadDietData,
  loadDietRange,
  loadFoods,
  loadHomeRange,
  loadRecords,
  saveAllData,
  saveDietData,
  saveDietRange,
  saveFoods,
  saveHomeRange,
  saveRecords,
} from './src/storage';
import type { ThemeColors } from './src/theme';
import { useAppUpdate } from './src/useAppUpdate';
import { useTheme } from './src/useTheme';

export default function App() {
  const { scheme, colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const update = useAppUpdate();
  const [records, setRecords] = useState<RecordsMap>({});
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [today, setToday] = useState(() => todayKey());
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [range, setRange] = useState<DateRangeSelection>(DEFAULT_HOME_RANGE);
  const [rangeModalVisible, setRangeModalVisible] = useState(false);
  const [dietData, setDietData] = useState<DietData>(EMPTY_DIET_DATA);
  const [dietDate, setDietDate] = useState(today);
  const [dietRange, setDietRange] = useState<DateRangeSelection>(DEFAULT_DIET_RANGE);
  const [dietRangeModalVisible, setDietRangeModalVisible] = useState(false);
  const [dietModal, setDietModal] = useState<{ dateKey: string; meal: DietMeal } | null>(null);
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const swipePosition = useSharedValue(0);
  const loadedRef = useRef(false);
  const dietLoadedRef = useRef(false);
  const foodsLoadedRef = useRef(false);
  const rangeTouchedRef = useRef(false);
  const dietRangeTouchedRef = useRef(false);
  const prevTodayRef = useRef(today);

  const dateKeys = useMemo(
    () => resolveHomeDateKeys(range, today, records),
    [range, today, records],
  );

  // BMI 自动带入的体重取自全部记录中不晚于今天的最新一条有效体重，不随主页范围或回看天数变化
  const latestWeight = useMemo(() => findLatestWeight(records, today), [records, today]);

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
    loadDietData().then((stored) => {
      if (cancelled) return;
      dietLoadedRef.current = true;
      setDietData(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (dietLoadedRef.current) {
      void saveDietData(dietData);
    }
  }, [dietData]);

  useEffect(() => {
    let cancelled = false;
    loadFoods().then((stored) => {
      if (cancelled) return;
      foodsLoadedRef.current = true;
      setFoods(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (foodsLoadedRef.current) {
      void saveFoods(foods);
    }
  }, [foods]);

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

  useEffect(() => {
    let cancelled = false;
    loadDietRange().then((stored) => {
      if (cancelled || dietRangeTouchedRef.current) return;
      setDietRange(stored);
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

  // 跨过零点时若仍停留在“今天”，饮食页自动跟随到新的一天；查看历史日期时保持不变
  useEffect(() => {
    const prevToday = prevTodayRef.current;
    if (prevToday === today) return;
    prevTodayRef.current = today;
    setDietDate((prev) => (prev === prevToday ? today : prev));
  }, [today]);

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

  const activeIndex = TAB_ORDER.indexOf(activeTab);

  // 左右滑动或点击底部栏目切换栏目，边界处保持不变；切换时收起键盘避免输入框残留在非当前栏目
  const handlePageIndexChange = useCallback((index: number) => {
    const nextTab = TAB_ORDER[index];
    if (nextTab === undefined) return;
    Keyboard.dismiss();
    setActiveTab(nextTab);
  }, []);

  const handleTabPress = useCallback((tab: TabKey) => {
    Keyboard.dismiss();
    setActiveTab(tab);
  }, []);

  const closeModal = useCallback(() => setEditingDate(null), []);

  const closeRangeModal = useCallback(() => setRangeModalVisible(false), []);

  const applyRange = useCallback((next: DateRangeSelection) => {
    rangeTouchedRef.current = true;
    setRange(next);
    void saveHomeRange(next);
    setRangeModalVisible(false);
  }, []);

  const closeDietRangeModal = useCallback(() => setDietRangeModalVisible(false), []);

  const applyDietRange = useCallback((next: DateRangeSelection) => {
    dietRangeTouchedRef.current = true;
    setDietRange(next);
    void saveDietRange(next);
    setDietRangeModalVisible(false);
  }, []);

  const handleDietChangeDate = useCallback(
    (nextDateKey: string) => {
      if (nextDateKey > today) return;
      setDietDate(nextDateKey);
    },
    [today],
  );

  const handleDietWindowStartChange = useCallback(
    (nextStart: string) => {
      setDietData((prev) => setDietWindowStart(prev, dietDate, nextStart));
    },
    [dietDate],
  );

  const handlePressDietMeal = useCallback(
    (meal: DietMeal) => {
      setDietModal({ dateKey: dietDate, meal });
    },
    [dietDate],
  );

  const closeDietModal = useCallback(() => setDietModal(null), []);

  // 保存餐次只勾选主页对应三餐，清除饮食记录不回退主页已有打卡
  const handleSaveDietMealTime = useCallback(
    (time: string) => {
      if (!dietModal) return;
      const { dateKey, meal } = dietModal;
      setDietData((prev) => setDietMealTime(prev, dateKey, meal, time));
      setRecords((prev) => markHomeMealEaten(prev, dateKey, meal));
      setDietModal(null);
    },
    [dietModal],
  );

  const handleClearDietMealTime = useCallback(() => {
    if (!dietModal) return;
    const { dateKey, meal } = dietModal;
    setDietData((prev) => setDietMealTime(prev, dateKey, meal, null));
    setDietModal(null);
  }, [dietModal]);

  const handleAddFood = useCallback((fields: FoodFields) => {
    setFoods((prev) => addFood(prev, fields, createFoodId(prev)));
  }, []);

  const handleUpdateFood = useCallback((id: string, fields: FoodFields) => {
    setFoods((prev) => updateFood(prev, id, fields));
  }, []);

  const handleDeleteFood = useCallback((id: string) => {
    setFoods((prev) => removeFood(prev, id));
  }, []);

  // 导入覆盖本机全部数据后同步内存状态、关闭已打开的编辑弹窗，并让计算页重新读取身高与营养目标
  const handleImportData = useCallback(async (data: BackupData) => {
    const saved = await saveAllData(data);
    if (!saved) throw new Error('保存导入数据失败');
    loadedRef.current = true;
    dietLoadedRef.current = true;
    foodsLoadedRef.current = true;
    rangeTouchedRef.current = true;
    dietRangeTouchedRef.current = true;
    setRecords(data.records);
    setDietData(data.diet);
    setFoods(data.foods);
    setRange(data.settings.homeRange);
    setDietRange(data.settings.dietRange);
    setEditingDate(null);
    setRangeModalVisible(false);
    setDietRangeModalVisible(false);
    setDietModal(null);
    setDataVersion((prev) => prev + 1);
  }, []);

  // 清空本机全部数据后把界面状态恢复为初始空数据，并让计算页重新读取身高与营养目标
  const handleClearData = useCallback(async () => {
    const cleared = await clearAllData();
    if (!cleared) throw new Error('清空本机数据失败');
    loadedRef.current = true;
    dietLoadedRef.current = true;
    foodsLoadedRef.current = true;
    rangeTouchedRef.current = true;
    dietRangeTouchedRef.current = true;
    setRecords({});
    setDietData(EMPTY_DIET_DATA);
    setFoods([]);
    setRange(DEFAULT_HOME_RANGE);
    setDietRange(DEFAULT_DIET_RANGE);
    setEditingDate(null);
    setRangeModalVisible(false);
    setDietRangeModalVisible(false);
    setDietModal(null);
    setDataVersion((prev) => prev + 1);
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <SafeAreaView testID="app-root" style={styles.safeArea} edges={['top']}>
        <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
        <KeyboardAvoidingView
          style={styles.content}
          behavior="padding"
          enabled={
            editingDate === null &&
            !rangeModalVisible &&
            !dietRangeModalVisible &&
            dietModal === null
          }
        >
          <SwipePages
            activeIndex={activeIndex}
            position={swipePosition}
            onIndexChange={handlePageIndexChange}
          >
            <View style={styles.page}>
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
            <View style={styles.page}>
              <DietScreen
                data={dietData}
                dateKey={dietDate}
                today={today}
                overviewRange={dietRange}
                onChangeDate={handleDietChangeDate}
                onWindowStartChange={handleDietWindowStartChange}
                onPressMeal={handlePressDietMeal}
              />
              <DateRangeBar
                selection={dietRange}
                onPress={() => setDietRangeModalVisible(true)}
                testIDPrefix="diet-range"
              />
            </View>
            <View style={styles.page}>
              <FoodScreen
                foods={foods}
                onAdd={handleAddFood}
                onUpdate={handleUpdateFood}
                onDelete={handleDeleteFood}
              />
            </View>
            <View style={styles.page}>
              <CalcScreen
                records={records}
                latestWeight={latestWeight}
                today={today}
                todayWeight={records[today]?.weight}
                dataVersion={dataVersion}
              />
            </View>
            <View style={styles.page}>
              <MineScreen
                records={records}
                dietData={dietData}
                foods={foods}
                today={today}
                update={update}
                onImport={handleImportData}
                onClear={handleClearData}
              />
            </View>
          </SwipePages>
          {keyboardVisible ? null : (
            <BottomTabs
              activeTab={activeTab}
              position={swipePosition}
              updateBadge={update.manifest !== null}
              onChange={handleTabPress}
            />
          )}
        </KeyboardAvoidingView>
        {rangeModalVisible ? (
          <DateRangeModal
            selection={range}
            today={today}
            earliestAllDate={findEarliestRecordDate(records, today)}
            onCancel={closeRangeModal}
            onApply={applyRange}
          />
        ) : null}
        {dietRangeModalVisible ? (
          <DateRangeModal
            selection={dietRange}
            today={today}
            earliestAllDate={findEarliestDietDate(dietData, today)}
            testIDPrefix="diet-range"
            onCancel={closeDietRangeModal}
            onApply={applyDietRange}
          />
        ) : null}
        {dietModal !== null ? (
          <DietTimeModal
            key={`${dietModal.dateKey}:${dietModal.meal}`}
            meal={dietModal.meal}
            windowStart={getDayWindowStart(dietData, dietModal.dateKey)}
            initialTime={dietData.days[dietModal.dateKey]?.meals[dietModal.meal]}
            onCancel={closeDietModal}
            onSave={handleSaveDietMealTime}
            onClear={handleClearDietMealTime}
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
    </GestureHandlerRootView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
    },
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
  });
}
