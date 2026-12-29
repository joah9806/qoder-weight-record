// 主题 Hook 模块：读取系统深浅外观并返回对应主题模式与颜色令牌；不包含业务逻辑。
import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { getThemeColors, resolveThemeMode, type ThemeColors, type ThemeMode } from './theme';

export type Theme = {
  scheme: ThemeMode;
  colors: ThemeColors;
};

export function useTheme(): Theme {
  const systemScheme = useColorScheme();
  const scheme = resolveThemeMode(systemScheme);
  return useMemo(
    () => ({ scheme, colors: getThemeColors(scheme) }),
    [scheme],
  );
}
