// 栏目分页容器组件：把五个栏目页并排放入横向轨道，拖动时当前页与相邻页实时跟随手指移动，松手后按拖动距离或速度滑到相邻页或回弹；边界方向不产生位移，不拦截纵向滚动、按钮点击与时间轴拖动，不负责栏目内容与选中状态。
import {
  Children,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import {
  EASE_OUT,
  MOTION,
  USE_NATIVE_DRIVER,
  useAnimatedValue,
  useReduceMotion,
} from '../motion';
import {
  clampSwipeOffset,
  resolveSwipeTargetIndex,
  shouldClaimHorizontalSwipe,
} from '../swipe';

type SwipePagesProps = {
  activeIndex: number;
  onIndexChange: (index: number) => void;
  children: ReactNode;
};

export function SwipePages({ activeIndex, onIndexChange, children }: SwipePagesProps) {
  const reduceMotion = useReduceMotion();
  const { width: windowWidth } = useWindowDimensions();
  const [pageWidth, setPageWidth] = useState(() => Math.max(1, windowWidth));
  const pages = useMemo(() => Children.toArray(children), [children]);
  const pageCount = pages.length;
  const canGoPrev = activeIndex > 0;
  const canGoNext = activeIndex >= 0 && activeIndex < pageCount - 1;
  const translateX = useAnimatedValue(-activeIndex * pageWidth);
  const previousWidthRef = useRef(pageWidth);
  const previousIndexRef = useRef(activeIndex);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth <= 0) return;
    setPageWidth((current) => (Math.abs(current - nextWidth) > 0.5 ? nextWidth : current));
  }, []);

  // 仅在横向位移明显占优且该方向还有相邻栏目时接管手势；拖动过程直接更新轨道位移，不经过 React 状态
  const panResponder = useMemo(() => {
    let dragStart = -activeIndex * pageWidth;

    // 松手后按拖动距离或速度决定停在当前页还是相邻页；滑向相邻页时在动画结束后同步选中栏目
    const settle = (offset: number, vx: number) => {
      if (pageWidth <= 0) return;
      const targetIndex = resolveSwipeTargetIndex(activeIndex, pageCount, offset, vx, pageWidth);
      const targetValue = -targetIndex * pageWidth;
      const notify = () => {
        if (targetIndex !== activeIndex) onIndexChange(targetIndex);
      };
      if (reduceMotion) {
        translateX.stopAnimation();
        translateX.setValue(targetValue);
        notify();
        return;
      }
      Animated.timing(translateX, {
        toValue: targetValue,
        duration: MOTION.pageSettle,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start(({ finished }) => {
        if (finished) notify();
      });
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) => {
        if (!shouldClaimHorizontalSwipe(gesture.dx, gesture.dy)) return false;
        return gesture.dx < 0 ? canGoNext : canGoPrev;
      },
      onPanResponderGrant: () => {
        translateX.stopAnimation((value) => {
          dragStart = value;
        });
      },
      onPanResponderMove: (_, gesture) => {
        const offset = clampSwipeOffset(
          dragStart + activeIndex * pageWidth + gesture.dx,
          pageWidth,
          canGoPrev,
          canGoNext,
        );
        translateX.setValue(-activeIndex * pageWidth + offset);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, gesture) => {
        const offset = clampSwipeOffset(
          dragStart + activeIndex * pageWidth + gesture.dx,
          pageWidth,
          canGoPrev,
          canGoNext,
        );
        settle(offset, gesture.vx);
      },
      onPanResponderTerminate: () => {
        settle(0, 0);
      },
    });
  }, [
    activeIndex,
    canGoNext,
    canGoPrev,
    onIndexChange,
    pageCount,
    pageWidth,
    reduceMotion,
    translateX,
  ]);

  // 外部切换栏目（底部按钮）或容器宽度变化时直接对齐当前栏目；滑动松手触发的切换已在动画结束后对齐
  useEffect(() => {
    const widthChanged = previousWidthRef.current !== pageWidth;
    const indexChanged = previousIndexRef.current !== activeIndex;
    previousWidthRef.current = pageWidth;
    previousIndexRef.current = activeIndex;
    if (!widthChanged && !indexChanged) return;
    translateX.stopAnimation();
    translateX.setValue(-activeIndex * pageWidth);
  }, [activeIndex, pageWidth, translateX]);

  useEffect(
    () => () => {
      translateX.stopAnimation();
    },
    [translateX],
  );

  return (
    <View
      testID="swipe-pages"
      style={styles.viewport}
      onLayout={handleLayout}
      {...panResponder.panHandlers}
    >
      <Animated.View
        testID="swipe-track"
        style={[styles.track, { width: pageWidth * pageCount, transform: [{ translateX }] }]}
      >
        {pages.map((page, index) => {
          const isActive = index === activeIndex;
          return (
            <View
              key={index}
              testID={`swipe-page-${index}`}
              style={[styles.pageSlot, { width: pageWidth }]}
              pointerEvents={isActive ? 'auto' : 'none'}
              accessibilityElementsHidden={!isActive}
              importantForAccessibility={isActive ? 'auto' : 'no-hide-descendants'}
            >
              {page}
            </View>
          );
        })}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: {
    flex: 1,
    overflow: 'hidden',
  },
  track: {
    flexDirection: 'row',
    height: '100%',
  },
  pageSlot: {
    height: '100%',
  },
});
