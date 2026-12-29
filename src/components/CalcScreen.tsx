// 计算栏目页面：统一滚动承载 BMI 计算与每日营养素计算；不读写存储，也不修改打卡记录。
import { ScrollView, StyleSheet } from 'react-native';
import { BmiCalculator, type LatestWeight } from './BmiCalculator';
import { MacroCalculator } from './MacroCalculator';

type CalcScreenProps = {
  latestWeight?: LatestWeight;
  today: string;
  todayWeight?: number;
};

export function CalcScreen({ latestWeight, today, todayWeight }: CalcScreenProps) {
  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <BmiCalculator latestWeight={latestWeight} />
      <MacroCalculator today={today} todayWeight={todayWeight} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    gap: 10,
    paddingBottom: 8,
  },
});
