// 动效基础模块：统一动效时长与缓动、减弱动效检测、按压缩放与输入聚焦边框；不包含具体界面内容。
import { useCallback, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  type EventSubscription,
} from 'react-native';
import type { ThemeColors } from './theme';

export const MOTION = {
  press: 140,
  focus: 140,
  state: 180,
  enter: 200,
  exit: 160,
  backdropIn: 200,
  modalIn: 220,
  hintIn: 170,
  hintOut: 130,
  holdReset: 160,
  checkIn: 160,
  checkOut: 110,
  chartFade: 140,
  errorIn: 140,
  pageSettle: 220,
} as const;

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

// 跨平台稳定的 Animated.Value：按首帧初值创建一次，避免渲染中读取 ref
export function useAnimatedValue(initialValue: number): Animated.Value {
  return useState(() => new Animated.Value(initialValue))[0];
}

// Web 由 JS 驱动避免缺少原生动画模块的警告，原生平台使用合成层驱动
export const USE_NATIVE_DRIVER = Platform.OS !== 'web';

// Web 首屏即可读取系统减弱动效偏好，避免入场动画先播放一帧
function initialReduceMotion(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(initialReduceMotion);

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (!cancelled) setReduceMotion(enabled);
      })
      .catch(() => {});
    const subscription: EventSubscription | null = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, []);

  return reduceMotion;
}

export function usePressScaleValue(scaleTo: number, reduceMotion: boolean) {
  const scale = useAnimatedValue(1);

  useEffect(() => {
    if (!reduceMotion) return;
    scale.stopAnimation();
    scale.setValue(1);
  }, [reduceMotion, scale]);

  useEffect(
    () => () => {
      scale.stopAnimation();
    },
    [scale],
  );

  const onPressIn = useCallback(() => {
    if (reduceMotion) return;
    scale.stopAnimation();
    Animated.timing(scale, {
      toValue: scaleTo,
      duration: MOTION.press,
      easing: EASE_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [reduceMotion, scale, scaleTo]);

  const onPressOut = useCallback(() => {
    if (reduceMotion) return;
    scale.stopAnimation();
    Animated.timing(scale, {
      toValue: 1,
      duration: MOTION.press,
      easing: EASE_OUT,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [reduceMotion, scale]);

  return { scale, onPressIn, onPressOut };
}

export function usePressScale(scaleTo: number) {
  const reduceMotion = useReduceMotion();
  return usePressScaleValue(scaleTo, reduceMotion);
}

// 输入框边框在默认、聚焦与错误三种状态间过渡
export function useFocusBorder(
  colors: ThemeColors,
  focused: boolean,
  invalid: boolean,
  reduceMotion: boolean,
) {
  const target = invalid ? 2 : focused ? 1 : 0;
  const mix = useAnimatedValue(target);

  useEffect(() => {
    if (reduceMotion) {
      mix.setValue(target);
      return;
    }
    Animated.timing(mix, {
      toValue: target,
      duration: MOTION.focus,
      easing: EASE_OUT,
      useNativeDriver: false,
    }).start();
  }, [mix, reduceMotion, target]);

  return mix.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [colors.border, colors.accent, colors.danger],
    extrapolate: 'clamp',
  });
}
