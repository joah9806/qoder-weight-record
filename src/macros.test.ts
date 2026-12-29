// 营养素单元测试：校验每公斤目标克数解析、斤→kg 换算、每日摄入量计算与格式化。
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MACRO_RATES,
  calculateDailyMacros,
  formatGrams,
  formatKg,
  formatPerKg,
  jinToKg,
  parsePerKgInput,
} from './macros';

describe('parsePerKgInput', () => {
  it('接受 0–20 g/kg 的整数或一至两位小数', () => {
    expect(parsePerKgInput('0.8')).toBe(0.8);
    expect(parsePerKgInput(' 0.5 ')).toBe(0.5);
    expect(parsePerKgInput('0.85')).toBe(0.85);
    expect(parsePerKgInput('0')).toBe(0);
    expect(parsePerKgInput('20')).toBe(20);
    expect(parsePerKgInput('20.00')).toBe(20);
  });

  it('拒绝越界、超过两位小数和非数字输入', () => {
    expect(parsePerKgInput('')).toBeNull();
    expect(parsePerKgInput('-0.5')).toBeNull();
    expect(parsePerKgInput('20.01')).toBeNull();
    expect(parsePerKgInput('0.855')).toBeNull();
    expect(parsePerKgInput('.8')).toBeNull();
    expect(parsePerKgInput('abc')).toBeNull();
  });
});

describe('jinToKg', () => {
  it('按 1 斤 = 0.5 kg 换算', () => {
    expect(jinToKg(152.6)).toBeCloseTo(76.3, 5);
    expect(jinToKg(100)).toBe(50);
  });
});

describe('calculateDailyMacros', () => {
  it('按体重 kg 乘以每公斤目标克数计算营养素克数', () => {
    const macros = calculateDailyMacros(jinToKg(152.6), DEFAULT_MACRO_RATES);
    expect(macros.protein).toBeCloseTo(38.15, 5);
    expect(macros.carbs).toBeCloseTo(61.04, 5);
    expect(macros.fat).toBeCloseTo(45.78, 5);
  });

  it('支持自定义目标与 0 g/kg', () => {
    const macros = calculateDailyMacros(70, { protein: 1.2, carbs: 2, fat: 0 });
    expect(macros.protein).toBeCloseTo(84, 5);
    expect(macros.carbs).toBeCloseTo(140, 5);
    expect(macros.fat).toBe(0);
  });

  it('格式化克数、公斤数与每公斤目标', () => {
    expect(formatGrams(38.15)).toBe('38.2');
    expect(formatGrams(61.04)).toBe('61.0');
    expect(formatGrams(45.78)).toBe('45.8');
    expect(formatGrams(0)).toBe('0.0');
    expect(formatKg(76.3)).toBe('76.3');
    expect(formatKg(76)).toBe('76.0');
    expect(formatPerKg(0.8)).toBe('0.8');
    expect(formatPerKg(1.25)).toBe('1.25');
  });
});
