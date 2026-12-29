// BMI 单元测试：校验身高解析、斤→kg 换算、BMI 计算及中国成人分类边界。
import { describe, expect, it } from 'vitest';
import { calculateBmi, classifyBmi, formatBmi, parseHeightInput } from './bmi';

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
