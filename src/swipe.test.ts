// 栏目滑动分页手势测试：覆盖横向接管判定、拖动偏移限位、松手切换方向与目标栏目索引判定。
import { describe, expect, it } from 'vitest';
import {
  SWIPE_CLAIM_DISTANCE,
  SWIPE_FLING_MIN_DISTANCE,
  SWIPE_FLING_VELOCITY,
  SWIPE_SNAP_DISTANCE_RATIO,
  clampSwipeOffset,
  resolveSwipeDirection,
  resolveSwipeTargetIndex,
  shouldClaimHorizontalSwipe,
} from './swipe';

const PAGE_WIDTH = 390;
const SNAP_DISTANCE = PAGE_WIDTH * SWIPE_SNAP_DISTANCE_RATIO;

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

describe('拖动偏移限位', () => {
  it('相邻栏目存在时跟随手指位移，最大不超过一页宽度', () => {
    expect(clampSwipeOffset(-120, PAGE_WIDTH, true, true)).toBe(-120);
    expect(clampSwipeOffset(86.5, PAGE_WIDTH, true, true)).toBe(86.5);
    expect(clampSwipeOffset(-600, PAGE_WIDTH, true, true)).toBe(-PAGE_WIDTH);
    expect(clampSwipeOffset(600, PAGE_WIDTH, true, true)).toBe(PAGE_WIDTH);
  });

  it('边界方向不产生位移', () => {
    expect(clampSwipeOffset(120, PAGE_WIDTH, false, true)).toBe(0);
    expect(clampSwipeOffset(-120, PAGE_WIDTH, true, false)).toBe(0);
    expect(clampSwipeOffset(-120, PAGE_WIDTH, false, true)).toBe(-120);
    expect(clampSwipeOffset(120, PAGE_WIDTH, true, false)).toBe(120);
  });

  it('宽度无效或位移非有限数时回到原位', () => {
    expect(clampSwipeOffset(-80, 0, true, true)).toBe(0);
    expect(clampSwipeOffset(-80, -390, true, true)).toBe(0);
    expect(clampSwipeOffset(Number.NaN, PAGE_WIDTH, true, true)).toBe(0);
  });
});

describe('松手切换方向判定', () => {
  it('向左滑切到下一个栏目，向右滑切到上一个栏目', () => {
    expect(resolveSwipeDirection(-SNAP_DISTANCE, 0, PAGE_WIDTH)).toBe(1);
    expect(resolveSwipeDirection(-200, -0.1, PAGE_WIDTH)).toBe(1);
    expect(resolveSwipeDirection(SNAP_DISTANCE, 0, PAGE_WIDTH)).toBe(-1);
    expect(resolveSwipeDirection(SNAP_DISTANCE + 30, 0.1, PAGE_WIDTH)).toBe(-1);
  });

  it('距离达到页面宽度四分之一时忽略速度', () => {
    expect(resolveSwipeDirection(-SNAP_DISTANCE, -5, PAGE_WIDTH)).toBe(1);
    expect(resolveSwipeDirection(SNAP_DISTANCE, 5, PAGE_WIDTH)).toBe(-1);
    expect(resolveSwipeDirection(-SNAP_DISTANCE - 1, 0, PAGE_WIDTH)).toBe(1);
  });

  it('短距离快速轻扫也可切换', () => {
    expect(resolveSwipeDirection(-SWIPE_FLING_MIN_DISTANCE, -SWIPE_FLING_VELOCITY, PAGE_WIDTH)).toBe(1);
    expect(resolveSwipeDirection(SWIPE_FLING_MIN_DISTANCE, SWIPE_FLING_VELOCITY, PAGE_WIDTH)).toBe(-1);
  });

  it('距离不足、速度不足、方向相反或回弹时视为未切换', () => {
    expect(resolveSwipeDirection(0, 0, PAGE_WIDTH)).toBeNull();
    expect(resolveSwipeDirection(-SNAP_DISTANCE + 1, 0, PAGE_WIDTH)).toBeNull();
    expect(resolveSwipeDirection(-SNAP_DISTANCE + 1, -0.1, PAGE_WIDTH)).toBeNull();
    expect(resolveSwipeDirection(SWIPE_FLING_MIN_DISTANCE - 1, -2, PAGE_WIDTH)).toBeNull();
    expect(resolveSwipeDirection(-SWIPE_FLING_MIN_DISTANCE, -SWIPE_FLING_VELOCITY + 0.01, PAGE_WIDTH)).toBeNull();
    expect(resolveSwipeDirection(SWIPE_FLING_MIN_DISTANCE, SWIPE_FLING_VELOCITY - 0.01, PAGE_WIDTH)).toBeNull();
    expect(resolveSwipeDirection(-SWIPE_FLING_MIN_DISTANCE, SWIPE_FLING_VELOCITY, PAGE_WIDTH)).toBeNull();
    expect(resolveSwipeDirection(-40, 0, PAGE_WIDTH)).toBeNull();
  });

  it('页面宽度无效时不切换', () => {
    expect(resolveSwipeDirection(-200, -1, 0)).toBeNull();
    expect(resolveSwipeDirection(-200, -1, -10)).toBeNull();
  });
});

describe('松手目标栏目索引', () => {
  it('根据拖动方向切换到相邻栏目索引', () => {
    expect(resolveSwipeTargetIndex(1, 5, -200, 0, PAGE_WIDTH)).toBe(2);
    expect(resolveSwipeTargetIndex(1, 5, 200, 0, PAGE_WIDTH)).toBe(0);
  });

  it('未达到切换条件时停留当前栏目', () => {
    expect(resolveSwipeTargetIndex(2, 5, -40, 0, PAGE_WIDTH)).toBe(2);
    expect(resolveSwipeTargetIndex(2, 5, 0, 0, PAGE_WIDTH)).toBe(2);
  });

  it('首尾边界不会越界', () => {
    expect(resolveSwipeTargetIndex(0, 5, 200, 0, PAGE_WIDTH)).toBe(0);
    expect(resolveSwipeTargetIndex(4, 5, -200, 0, PAGE_WIDTH)).toBe(4);
    expect(resolveSwipeTargetIndex(0, 5, -200, 0, PAGE_WIDTH)).toBe(1);
    expect(resolveSwipeTargetIndex(4, 5, 200, 0, PAGE_WIDTH)).toBe(3);
  });
});
