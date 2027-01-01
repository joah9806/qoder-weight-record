// 主题模块：集中定义深色与浅色模式的颜色令牌及模式解析；不包含组件样式或业务逻辑。
export type ThemeMode = 'light' | 'dark';

export type ThemeColors = {
  background: string;
  surface: string;
  headerSurface: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentText: string;
  backdrop: string;
  inputBackground: string;
  warning: string;
  info: string;
  danger: string;
};

export const darkColors: ThemeColors = {
  background: '#0d1310',
  surface: '#141c17',
  headerSurface: '#1e2a23',
  border: '#222e27',
  textPrimary: '#eef3ef',
  textSecondary: '#cfdad2',
  textMuted: '#93a59a',
  accent: '#58d68d',
  accentText: '#08130d',
  backdrop: 'rgba(0, 0, 0, 0.62)',
  inputBackground: '#0f1713',
  warning: '#f0b35e',
  info: '#7fb5e6',
  danger: '#e5806f',
};

// 浅色模式：白底黑字，控制文字与强调色在白色背景上的对比度
export const lightColors: ThemeColors = {
  background: '#ffffff',
  surface: '#ffffff',
  headerSurface: '#f2f4f3',
  border: '#e3e8e5',
  textPrimary: '#0f1713',
  textSecondary: '#2c3832',
  textMuted: '#637069',
  accent: '#15803d',
  accentText: '#ffffff',
  backdrop: 'rgba(0, 0, 0, 0.38)',
  inputBackground: '#f7f9f8',
  warning: '#b45309',
  info: '#1d4ed8',
  danger: '#c0392b',
};

// 无法获取系统外观时沿用原有深色主题
export function resolveThemeMode(scheme: string | null | undefined): ThemeMode {
  return scheme === 'light' ? 'light' : 'dark';
}

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'light' ? lightColors : darkColors;
}

// 将 6 位十六进制主题色转为带透明度的 8 位色值，用于状态标签的浅色底
export function withAlpha(hexColor: string, alpha: number): string {
  const clamped = Math.min(1, Math.max(0, alpha));
  const suffix = Math.round(clamped * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hexColor}${suffix}`;
}
