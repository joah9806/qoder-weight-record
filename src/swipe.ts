// 栏目滑动切换手势模块：判断横向滑动意图与左右切换方向；不绑定手势、不驱动动画，也不包含栏目界面。
export const SWIPE_CLAIM_DISTANCE = 18;
export const SWIPE_CLAIM_RATIO = 1.5;
export const SWIPE_TRIGGER_DISTANCE = 56;
export const SWIPE_FLING_VELOCITY = 0.35;
export const SWIPE_FLING_MIN_DISTANCE = 24;
export const SWIPE_ENTER_OFFSET = 28;
export const SWIPE_ENTER_OPACITY = 0.55;

// 1 表示切到下一个栏目（手指向左滑），-1 表示切到上一个栏目（手指向右滑）
export type SwipeDirection = 1 | -1;

// 仅在横向位移明显超过纵向位移时接管手势，避免与纵向滚动和点击冲突
export function shouldClaimHorizontalSwipe(dx: number, dy: number): boolean {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  return absX >= SWIPE_CLAIM_DISTANCE && absX > absY * SWIPE_CLAIM_RATIO;
}

// 达到距离阈值或短距离快速轻扫时判定切换方向，否则视为未完成滑动
export function resolveSwipeDirection(dx: number, vx: number): SwipeDirection | null {
  const distance = Math.abs(dx);
  const velocity = Math.abs(vx);
  const committed =
    distance >= SWIPE_TRIGGER_DISTANCE ||
    (distance >= SWIPE_FLING_MIN_DISTANCE && velocity >= SWIPE_FLING_VELOCITY);
  if (!committed || dx === 0) return null;
  return dx < 0 ? 1 : -1;
}
