// BMI 单元测试：校验身高解析、斤→kg 换算、BMI 计算、中国成人分类边界、全量最新体重查找与体重自动带入规则。
import { describe, expect, it } from 'vitest';
import {
  calculateBmi,
  classifyBmi,
  findLatestWeight,
  formatBmi,
  latestWeightKey,
  parseHeightInput,
  resolveWeightInput,
} from './bmi';

describe('parseHeightInput', () => {
  it('接受 50–250 cm 的整数或一位小数', () => {
    expect(parseHeightInput('175')).toBe(175);
    expect(parseHeightInput(' 165.5 ')).toBe(165.5);
    expect(parseHeightInput('50')).toBe(50);
    expect(parseHeightInput('250.0')).toBe(250);
  });

  it('拒绝越界、超过一位小数和非数字输入', () => {
    expect(parseHeightInput('')).toBeNull();
    expect(parseHeightInput('49.9')).toBeNull();
    expect(parseHeightInput('250.1')).toBeNull();
    expect(parseHeightInput('175.55')).toBeNull();
    expect(parseHeightInput('abc')).toBeNull();
    expect(parseHeightInput('-175')).toBeNull();
  });
});

describe('calculateBmi', () => {
  it('按 1 斤 = 0.5 kg 与身高 cm 换算计算 BMI', () => {
    expect(calculateBmi(175, 140)).toBeCloseTo(22.857, 3);
    expect(calculateBmi(160, 100)).toBeCloseTo(19.531, 3);
    expect(calculateBmi(170, 120)).toBeCloseTo(20.761, 3);
  });

  it('格式化为一位小数', () => {
    expect(formatBmi(calculateBmi(175, 140))).toBe('22.9');
  });
});

describe('classifyBmi', () => {
  it('按中国成人标准分类并正确处理边界值', () => {
    expect(classifyBmi(18.49)).toBe('underweight');
    expect(classifyBmi(18.5)).toBe('normal');
    expect(classifyBmi(23.99)).toBe('normal');
    expect(classifyBmi(24)).toBe('overweight');
    expect(classifyBmi(27.99)).toBe('overweight');
    expect(classifyBmi(28)).toBe('obese');
  });
});

describe('findLatestWeight', () => {
  const today = '2026-12-30';

  it('从全部记录中取不晚于今天的最新有效体重，不受 30 天窗口限制', () => {
    const records = {
      '2026-01-10': { weight: 160 },
      '2026-11-20': { weight: 154.2 },
      '2026-11-25': { weight: 153.8 },
      '2026-12-30': { breakfast: true },
    };
    expect(findLatestWeight(records, today)).toEqual({ weight: 153.8, dateKey: '2026-11-25' });
    expect(findLatestWeight({ '2026-11-20': { weight: 154.2 } }, today)).toEqual({
      weight: 154.2,
      dateKey: '2026-11-20',
    });
  });

  it('忽略未来日期、非法日期、无体重或无效体重记录', () => {
    const records = {
      '2027-01-02': { weight: 140 },
      '2026-02-30': { weight: 141 },
      'bad-date': { weight: 142 },
      '2026-12-29': { breakfast: true },
      '2026-12-28': { weight: 0 },
      '2026-12-27': { weight: -3 },
      '2026-12-26': { weight: Number.NaN },
      '2026-12-20': { weight: 155 },
    };
    expect(findLatestWeight(records, today)).toEqual({ weight: 155, dateKey: '2026-12-20' });
  });

  it('无有效体重时返回 undefined', () => {
    expect(findLatestWeight({}, today)).toBeUndefined();
    expect(findLatestWeight({ '2027-01-02': { weight: 150 } }, today)).toBeUndefined();
  });
});

describe('resolveWeightInput', () => {
  const latest = { weight: 152.6, dateKey: '2026-12-29' };
  const draft = { text: '140', baseKey: '2026-12-29:152.6' };

  it('无手动修改时自动带入最新体重', () => {
    expect(latestWeightKey(undefined)).toBe('');
    expect(latestWeightKey(latest)).toBe('2026-12-29:152.6');
    expect(resolveWeightInput(latest, null)).toEqual({ input: '152.6', edited: false });
    expect(resolveWeightInput(undefined, null)).toEqual({ input: '', edited: false });
  });

  it('最新体重未变化时保留手动输入', () => {
    expect(resolveWeightInput(latest, draft)).toEqual({ input: '140', edited: true });
    expect(resolveWeightInput(undefined, { text: '140', baseKey: '' })).toEqual({
      input: '140',
      edited: true,
    });
  });

  it('主页录入新日期或更新体重后自动覆盖手动输入', () => {
    expect(resolveWeightInput({ weight: 151.2, dateKey: '2026-12-30' }, draft)).toEqual({
      input: '151.2',
      edited: false,
    });
    expect(resolveWeightInput({ weight: 151, dateKey: '2026-12-29' }, draft)).toEqual({
      input: '151.0',
      edited: false,
    });
    expect(resolveWeightInput(latest, { text: '140', baseKey: '' })).toEqual({
      input: '152.6',
      edited: false,
    });
  });
});
