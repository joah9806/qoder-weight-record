// 栏目滑动切换手势测试：覆盖横向接管判定与切换方向判定。
import { describe, expect, it } from 'vitest';
import {
  SWIPE_CLAIM_DISTANCE,
  SWIPE_FLING_MIN_DISTANCE,
  SWIPE_FLING_VELOCITY,
  SWIPE_TRIGGER_DISTANCE,
  resolveSwipeDirection,
  shouldClaimHorizontalSwipe,
} from './swipe';

describe('横向滑动接管判定', () => {
  it('横向位移达到最小距离且明显大于纵向时接管', () => {
    expect(shouldClaimHorizontalSwipe(SWIPE_CLAIM_DISTANCE, 0)).toBe(true);
    expect(shouldClaimHorizontalSwipe(-SWIPE_CLAIM_DISTANCE, 10)).toBe(true);
    expect(shouldClaimHorizontalSwipe(-80, -40)).toBe(true);
    expect(shouldClaimHorizontalSwipe(120, 60)).toBe(true);
  });

  it('距离不足或纵向位移偏大时不接管', () => {
    expect(shouldClaimHorizontalSwipe(0, 0)).toBe(false);
    expect(shouldClaimHorizontalSwipe(SWIPE_CLAIM_DISTANCE - 1, 0)).toBe(false);
    expect(shouldClaimHorizontalSwipe(-SWIPE_CLAIM_DISTANCE + 1, 0)).toBe(false);
    expect(shouldClaimHorizontalSwipe(60, 40)).toBe(false);
    expect(shouldClaimHorizontalSwipe(-60, 41)).toBe(false);
    expect(shouldClaimHorizontalSwipe(10, 100)).toBe(false);
  });
});

describe('滑动方向判定', () => {
  it('向左滑切到下一个栏目，向右滑切到上一个栏目', () => {
    expect(resolveSwipeDirection(-SWIPE_TRIGGER_DISTANCE, 0)).toBe(1);
    expect(resolveSwipeDirection(-200, -0.1)).toBe(1);
    expect(resolveSwipeDirection(SWIPE_TRIGGER_DISTANCE, 0)).toBe(-1);
    expect(resolveSwipeDirection(90, 0.1)).toBe(-1);
  });

  it('距离达到触发阈值时忽略速度', () => {
    expect(resolveSwipeDirection(-SWIPE_TRIGGER_DISTANCE, -5)).toBe(1);
    expect(resolveSwipeDirection(SWIPE_TRIGGER_DISTANCE, 5)).toBe(-1);
  });

  it('短距离快速轻扫也可切换', () => {
    expect(resolveSwipeDirection(-SWIPE_FLING_MIN_DISTANCE, -SWIPE_FLING_VELOCITY)).toBe(1);
    expect(resolveSwipeDirection(SWIPE_FLING_MIN_DISTANCE, SWIPE_FLING_VELOCITY)).toBe(-1);
  });

  it('距离不足、速度不足或回弹时视为未切换', () => {
    expect(resolveSwipeDirection(0, 0)).toBeNull();
    expect(resolveSwipeDirection(-SWIPE_TRIGGER_DISTANCE + 1, 0)).toBeNull();
    expect(resolveSwipeDirection(SWIPE_FLING_MIN_DISTANCE - 1, -2)).toBeNull();
    expect(resolveSwipeDirection(-SWIPE_FLING_MIN_DISTANCE, -SWIPE_FLING_VELOCITY + 0.01)).toBeNull();
    expect(resolveSwipeDirection(SWIPE_FLING_MIN_DISTANCE, SWIPE_FLING_VELOCITY - 0.01)).toBeNull();
  });
});
