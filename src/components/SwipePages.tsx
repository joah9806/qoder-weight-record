// 栏目分页容器组件：把五个栏目页并排放入横向轨道，手势识别、跟手位移与松手回弹/切换在 UI 线程完成；拖动时当前页与相邻页实时跟随手指移动，松手后按拖动距离或速度滑到相邻页或回弹；边界方向不产生位移，不拦截纵向滚动、按钮点击与子页面拖动，不负责栏目内容与选中状态。
import {
  Children,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector,
  GestureStateManager,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { MOTION, useReduceMotion } from '../motion';
import {
  SWIPE_CLAIM_DISTANCE,
  SWIPE_CLAIM_RATIO,
  clampSwipeOffset,
  resolveSwipeTargetIndex,
  shouldClaimHorizontalSwipe,
} from '../swipe';
import { SwipeDragContext } from '../swipeDrag';

type SwipePagesProps = {
  activeIndex: number;
  onIndexChange: (index: number) => void;
  children: ReactNode;
};

const SWIPE_SETTLE_EASING = Easing.bezier(0.23, 1, 0.32, 1);

export function SwipePages({ activeIndex, onIndexChange, children }: SwipePagesProps) {
  const reduceMotion = useReduceMotion();
  const { width: windowWidth } = useWindowDimensions();
  const [pageWidth, setPageWidth] = useState(() => Math.max(1, windowWidth));
  const pages = useMemo(() => Children.toArray(children), [children]);
  const pageCount = pages.length;
  const canGoPrev = activeIndex > 0;
  const canGoNext = activeIndex >= 0 && activeIndex < pageCount - 1;
  const translateX = useSharedValue(-activeIndex * pageWidth);
  const childDragActive = useSharedValue(false);
  const dragging = useSharedValue(false);
  const touchStartX = useSharedValue(0);
  const touchStartY = useSharedValue(0);
  const dragStartX = useSharedValue(0);
  const dragOriginTranslate = useSharedValue(0);
  const previousWidthRef = useRef(pageWidth);
  const previousIndexRef = useRef(activeIndex);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth <= 0) return;
    setPageWidth((current) => (Math.abs(current - nextWidth) > 0.5 ? nextWidth : current));
  }, []);

  // 在 UI 线程按现有阈值判断是否接管横向手势；接管后跟手移动轨道，松手后按距离或速度切换或回弹
  const panGesture = usePanGesture({
    manualActivation: true,
    onTouchesDown: (event) => {
      const touch = event.changedTouches[0];
      if (event.numberOfTouches === 1 && touch) {
        touchStartX.set(touch.x);
        touchStartY.set(touch.y);
      }
    },
    onTouchesMove: (event) => {
      if (dragging.get()) return;
      if (childDragActive.get()) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const touch = event.allTouches[0];
      if (!touch) return;
      const dx = touch.x - touchStartX.get();
      const dy = touch.y - touchStartY.get();
      if (!shouldClaimHorizontalSwipe(dx, dy)) {
        if (Math.abs(dy) > SWIPE_CLAIM_DISTANCE / SWIPE_CLAIM_RATIO) {
          GestureStateManager.fail(event.handlerTag);
        }
        return;
      }
      const goingNext = dx < 0;
      if (goingNext ? !canGoNext : !canGoPrev) return;
      const currentTranslate = translateX.get();
      translateX.set(currentTranslate);
      dragOriginTranslate.set(currentTranslate);
      dragStartX.set(dx);
      dragging.set(true);
      GestureStateManager.activate(event.handlerTag);
    },
    onUpdate: (event) => {
      if (!dragging.get()) return;
      const dx = event.translationX - dragStartX.get();
      const offset = clampSwipeOffset(
        dragOriginTranslate.get() + activeIndex * pageWidth + dx,
        pageWidth,
        canGoPrev,
        canGoNext,
      );
      translateX.set(-activeIndex * pageWidth + offset);
    },
    onDeactivate: (event) => {
      if (!dragging.get()) return;
      dragging.set(false);
      const canceled = event.canceled;
      const dx = canceled ? 0 : event.translationX - dragStartX.get();
      const vx = canceled ? 0 : event.velocityX / 1000;
      const offset = canceled
        ? 0
        : clampSwipeOffset(
            dragOriginTranslate.get() + activeIndex * pageWidth + dx,
            pageWidth,
            canGoPrev,
            canGoNext,
          );
      const targetIndex = canceled
        ? activeIndex
        : resolveSwipeTargetIndex(activeIndex, pageCount, offset, vx, pageWidth);
      const targetTranslate = -targetIndex * pageWidth;
      if (reduceMotion) {
        translateX.set(targetTranslate);
        if (targetIndex !== activeIndex) {
          scheduleOnRN(onIndexChange, targetIndex);
        }
        return;
      }
      translateX.set(
        withTiming(
          targetTranslate,
          { duration: MOTION.pageSettle, easing: SWIPE_SETTLE_EASING },
          (finished) => {
            if (finished && targetIndex !== activeIndex) {
              scheduleOnRN(onIndexChange, targetIndex);
            }
          },
        ),
      );
    },
    onFinalize: () => {
      dragging.set(false);
      touchStartX.set(0);
      touchStartY.set(0);
    },
  });

  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }],
  }));

  // 外部切换栏目（底部按钮）或容器宽度变化时直接对齐当前栏目；滑动松手触发的切换已在动画结束后对齐
  useEffect(() => {
    const widthChanged = previousWidthRef.current !== pageWidth;
    const indexChanged = previousIndexRef.current !== activeIndex;
    previousWidthRef.current = pageWidth;
    previousIndexRef.current = activeIndex;
    if (!widthChanged && !indexChanged) return;
    translateX.set(-activeIndex * pageWidth);
  }, [activeIndex, pageWidth, translateX]);

  useEffect(
    () => () => {
      cancelAnimation(translateX);
    },
    [translateX],
  );

  return (
    <GestureDetector
      gesture={panGesture}
      touchAction="pan-y"
      userSelect="none"
      enableContextMenu={false}
    >
      <View testID="swipe-pages" style={styles.viewport} onLayout={handleLayout}>
        <SwipeDragContext.Provider value={childDragActive}>
          <Animated.View
            testID="swipe-track"
            style={[styles.track, { width: pageWidth * pageCount }, trackStyle]}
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
        </SwipeDragContext.Provider>
      </View>
    </GestureDetector>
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
