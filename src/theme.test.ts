import { describe, expect, it } from 'vitest';
import { darkColors, getThemeColors, lightColors, resolveThemeMode } from './theme';

describe('theme', () => {
  it('系统为浅色时使用白底黑字的浅色主题', () => {
    expect(resolveThemeMode('light')).toBe('light');
    expect(getThemeColors('light')).toBe(lightColors);
    expect(lightColors.background).toBe('#ffffff');
    expect(lightColors.surface).toBe('#ffffff');
    expect(lightColors.textPrimary).toBe('#0f1713');
  });

  it('系统为深色时沿用深色主题', () => {
    expect(resolveThemeMode('dark')).toBe('dark');
    expect(getThemeColors('dark')).toBe(darkColors);
    expect(darkColors.background).toBe('#0d1310');
    expect(darkColors.textPrimary).toBe('#eef3ef');
  });

  it('无法获取系统外观时默认深色', () => {
    expect(resolveThemeMode(null)).toBe('dark');
    expect(resolveThemeMode(undefined)).toBe('dark');
  });

  it('浅色与深色主题包含相同的颜色令牌', () => {
    expect(Object.keys(lightColors).sort()).toEqual(Object.keys(darkColors).sort());
  });
});
