// 栏目滑动切换容器组件：在五个栏目页外层识别左右滑动并回调切换方向，切换后让新栏目从滑动方向轻移淡入；纵向滚动、时间轴拖动与按钮点击保持原有响应，不负责栏目内容与选中状态。
import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { Animated, PanResponder, StyleSheet } from 'react-native';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  useReduceMotion,
} from '../motion';
import {
  SWIPE_ENTER_OFFSET,
  SWIPE_ENTER_OPACITY,
  resolveSwipeDirection,
  shouldClaimHorizontalSwipe,
  type SwipeDirection,
} from '../swipe';

type SwipePagesProps = {
  children: ReactNode;
  canGoPrev: boolean;
  canGoNext: boolean;
  onSwipe: (direction: SwipeDirection) => void;
};

export function SwipePages({ children, canGoPrev, canGoNext, onSwipe }: SwipePagesProps) {
  const reduceMotion = useReduceMotion();
  const translateX = useAnimatedValue(0);
  const opacity = useAnimatedValue(1);

  const animateEnter = useCallback(
    (direction: SwipeDirection) => {
      translateX.stopAnimation();
      opacity.stopAnimation();
      if (reduceMotion) {
        translateX.setValue(0);
        opacity.setValue(1);
        return;
      }
      translateX.setValue(direction * SWIPE_ENTER_OFFSET);
      opacity.setValue(SWIPE_ENTER_OPACITY);
      Animated.parallel([
        Animated.timing(translateX, {
          toValue: 0,
          duration: MOTION.enter,
          easing: EASE_OUT,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: MOTION.enter,
          easing: EASE_OUT,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]).start();
    },
    [opacity, reduceMotion, translateX],
  );

  // 仅在横向位移明显占优且该方向还有相邻栏目时接管手势，边界处直接不响应，不拦截纵向滚动与子级拖动
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) => {
          if (!shouldClaimHorizontalSwipe(gesture.dx, gesture.dy)) return false;
          return gesture.dx < 0 ? canGoNext : canGoPrev;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, gesture) => {
          const direction = resolveSwipeDirection(gesture.dx, gesture.vx);
          if (direction === null) return;
          if (direction === 1 ? !canGoNext : !canGoPrev) return;
          animateEnter(direction);
          onSwipe(direction);
        },
      }),
    [animateEnter, canGoNext, canGoPrev, onSwipe],
  );

  useEffect(() => {
    if (!reduceMotion) return;
    translateX.stopAnimation();
    opacity.stopAnimation();
    translateX.setValue(0);
    opacity.setValue(1);
  }, [opacity, reduceMotion, translateX]);

  useEffect(
    () => () => {
      translateX.stopAnimation();
      opacity.stopAnimation();
    },
    [opacity, translateX],
  );

  return (
    <Animated.View
      testID="swipe-pages"
      style={[styles.root, { opacity, transform: [{ translateX }] }]}
      {...panResponder.panHandlers}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
