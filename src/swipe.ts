// 栏目滑动分页手势模块：判断横向手势接管、限制拖动偏移与计算松手后的目标栏目；其中的计算函数带有 worklet 指令以便在 UI 线程执行，不绑定手势、不驱动动画，也不包含栏目界面。
export const SWIPE_CLAIM_DISTANCE = 18;
export const SWIPE_CLAIM_RATIO = 1.5;
export const SWIPE_SNAP_DISTANCE_RATIO = 0.25;
export const SWIPE_FLING_VELOCITY = 0.35;
export const SWIPE_FLING_MIN_DISTANCE = 24;

// 1 表示切到下一个栏目（手指向左滑），-1 表示切到上一个栏目（手指向右滑）
export type SwipeDirection = 1 | -1;

// 仅在横向位移明显超过纵向位移时接管手势，避免与纵向滚动和点击冲突
export function shouldClaimHorizontalSwipe(dx: number, dy: number): boolean {
  'worklet';
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  return absX >= SWIPE_CLAIM_DISTANCE && absX > absY * SWIPE_CLAIM_RATIO;
}

// 拖动偏移限制在当前页与相邻页之间：边界方向不产生位移，也不允许拖过一整页露出空白
export function clampSwipeOffset(
  dx: number,
  pageWidth: number,
  canGoPrev: boolean,
  canGoNext: boolean,
): number {
  'worklet';
  if (pageWidth <= 0 || !Number.isFinite(dx)) return 0;
  if (dx > 0 && !canGoPrev) return 0;
  if (dx < 0 && !canGoNext) return 0;
  return Math.max(-pageWidth, Math.min(pageWidth, dx));
}

// 松手时拖动达到页面宽度的四分之一，或短距离快速轻扫（速度方向与拖动方向一致）即判定切换方向
export function resolveSwipeDirection(
  dx: number,
  vx: number,
  pageWidth: number,
): SwipeDirection | null {
  'worklet';
  if (dx === 0 || pageWidth <= 0) return null;
  const distance = Math.abs(dx);
  const flingCommitted =
    distance >= SWIPE_FLING_MIN_DISTANCE &&
    Math.abs(vx) >= SWIPE_FLING_VELOCITY &&
    vx !== 0 &&
    (dx > 0) === (vx > 0);
  if (distance < pageWidth * SWIPE_SNAP_DISTANCE_RATIO && !flingCommitted) return null;
  return dx < 0 ? 1 : -1;
}

// 结合当前栏目与相邻栏目可用性计算松手后停留的栏目索引，无法切换时回到当前栏目
export function resolveSwipeTargetIndex(
  activeIndex: number,
  pageCount: number,
  dx: number,
  vx: number,
  pageWidth: number,
): number {
  'worklet';
  const direction = resolveSwipeDirection(dx, vx, pageWidth);
  if (direction === null) return activeIndex;
  const nextIndex = activeIndex + direction;
  if (nextIndex < 0 || nextIndex >= pageCount) return activeIndex;
  return nextIndex;
}
