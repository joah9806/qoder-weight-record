// 体重趋势领域逻辑单元测试：覆盖时间范围筛选、统计摘要、变化格式化与图表坐标计算。
import { describe, expect, it } from 'vitest';
import type { RecordsMap } from './records';
import {
  buildTrendChart,
  collectWeightPoints,
  formatWeightChange,
  summarizeWeights,
} from './trend';

const today = '2026-12-29';

const records: RecordsMap = {
  '2026-12-29': { weight: 152.6 },
  '2026-12-28': { weight: 152.1, breakfast: true },
  '2026-12-24': { weight: 153 },
  '2026-12-21': { weight: 153.4 },
  '2026-12-15': { weight: 154.2 },
  '2026-12-09': { weight: 153.8 },
  '2026-12-02': { weight: 154.8 },
  '2026-11-20': { weight: 156 },
  '2026-10-20': { weight: 157.2 },
  '2026-09-20': { weight: 158 },
  '2026-12-27': { breakfast: true },
  '2026-12-25': { weight: 0 },
  '2026-12-30': { weight: 151 },
};

describe('体重趋势时间范围筛选', () => {
  it('近 7 天 / 近 30 天 / 近 90 天 / 全部按时间范围筛选并按日期升序', () => {
    expect(collectWeightPoints(records, today, '7d').map((p) => p.dateKey)).toEqual([
      '2026-12-24',
      '2026-12-28',
      '2026-12-29',
    ]);
    expect(collectWeightPoints(records, today, '30d')).toHaveLength(7);
    expect(collectWeightPoints(records, today, '90d')).toHaveLength(9);
    expect(collectWeightPoints(records, today, 'all').map((p) => p.dateKey)).toEqual([
      '2026-09-20',
      '2026-10-20',
      '2026-11-20',
      '2026-12-02',
      '2026-12-09',
      '2026-12-15',
      '2026-12-21',
      '2026-12-24',
      '2026-12-28',
      '2026-12-29',
    ]);
  });

  it('包含范围起始边界，排除更早的日期', () => {
    const boundary: RecordsMap = {
      '2026-12-23': { weight: 150 },
      '2026-12-22': { weight: 151 },
      '2026-12-29': { weight: 152 },
    };
    expect(collectWeightPoints(boundary, today, '7d').map((p) => p.dateKey)).toEqual([
      '2026-12-23',
      '2026-12-29',
    ]);
    expect(collectWeightPoints(boundary, today, '30d')).toHaveLength(3);
  });

  it('忽略没有体重、无效体重与未来日期的记录', () => {
    const messy: RecordsMap = {
      '2026-12-29': { weight: 152 },
      '2026-12-28': { breakfast: true },
      '2026-12-27': { weight: -1 },
      '2026-12-30': { weight: 151 },
    };
    expect(collectWeightPoints(messy, today, 'all')).toEqual([
      { dateKey: '2026-12-29', weight: 152 },
    ]);
  });
});

describe('体重趋势统计摘要', () => {
  it('计算最新体重、区间变化、平均值、最低与最高', () => {
    const summary = summarizeWeights(collectWeightPoints(records, today, '30d'));
    expect(summary).not.toBeNull();
    expect(summary?.first.dateKey).toBe('2026-12-02');
    expect(summary?.latest).toEqual({ dateKey: '2026-12-29', weight: 152.6 });
    expect(summary?.change).toBe(-2.2);
    expect(summary?.average).toBe(153.4);
    expect(summary?.min).toBe(152.1);
    expect(summary?.max).toBe(154.8);
    expect(summary?.count).toBe(7);
  });

  it('空数据返回 null，浮点差值按一位小数取整', () => {
    expect(summarizeWeights([])).toBeNull();
    const summary = summarizeWeights([
      { dateKey: '2026-12-28', weight: 151.8 },
      { dateKey: '2026-12-29', weight: 152.6 },
    ]);
    expect(summary?.change).toBe(0.8);
    expect(summary?.average).toBe(152.2);
  });

  it('变化值带正负号并保留一位小数', () => {
    expect(formatWeightChange(0.8)).toBe('+0.8');
    expect(formatWeightChange(-0.799999999)).toBe('-0.8');
    expect(formatWeightChange(-2.2)).toBe('-2.2');
    expect(formatWeightChange(0)).toBe('0.0');
    expect(formatWeightChange(-0.04)).toBe('0.0');
  });
});

describe('体重趋势折线图坐标', () => {
  it('坐标点、路径、刻度与日期标签位于绘图区域内', () => {
    const points = collectWeightPoints(records, today, '30d');
    const geometry = buildTrendChart(points, today, '30d', 320, 190);
    expect(geometry).not.toBeNull();
    if (!geometry) return;

    expect(geometry.points).toHaveLength(7);
    expect(geometry.linePath.startsWith('M ')).toBe(true);
    expect(geometry.linePath).toContain(' L ');
    expect(geometry.areaPath.endsWith('Z')).toBe(true);
    expect(geometry.yTicks.length).toBeGreaterThanOrEqual(2);
    expect(geometry.yTicks.length).toBeLessThanOrEqual(6);

    for (const point of geometry.points) {
      expect(point.x).toBeGreaterThanOrEqual(geometry.plot.left);
      expect(point.x).toBeLessThanOrEqual(geometry.plot.right);
      expect(point.y).toBeGreaterThanOrEqual(geometry.plot.top);
      expect(point.y).toBeLessThanOrEqual(geometry.plot.bottom);
    }
    for (const tick of geometry.yTicks) {
      expect(tick.label.length).toBeGreaterThan(0);
      expect(tick.y).toBeGreaterThanOrEqual(geometry.plot.top);
      expect(tick.y).toBeLessThanOrEqual(geometry.plot.bottom);
    }

    expect(geometry.xLabels).toHaveLength(3);
    expect(geometry.xLabels[0]).toMatchObject({ label: '11-30', anchor: 'start' });
    expect(geometry.xLabels[2]).toMatchObject({ label: '12-29', anchor: 'end' });
    expect(geometry.points[geometry.points.length - 1].x).toBe(geometry.plot.right);
  });

  it('“全部”使用最早到最新记录日期作为横轴', () => {
    const points = collectWeightPoints(records, today, 'all');
    const geometry = buildTrendChart(points, today, 'all', 320, 190);
    expect(geometry).not.toBeNull();
    if (!geometry) return;
    expect(geometry.points[0].x).toBe(geometry.plot.left);
    expect(geometry.points[geometry.points.length - 1].x).toBe(geometry.plot.right);
    expect(geometry.xLabels[0]).toMatchObject({ label: '09-20', anchor: 'start' });
    expect(geometry.xLabels[2]).toMatchObject({ label: '12-29', anchor: 'end' });
  });

  it('单个数据点居中显示且不生成面积路径', () => {
    const points = [{ dateKey: today, weight: 152.6 }];
    const geometry = buildTrendChart(points, today, 'all', 320, 190);
    expect(geometry).not.toBeNull();
    if (!geometry) return;
    expect(geometry.points).toHaveLength(1);
    expect(geometry.points[0].x).toBe((geometry.plot.left + geometry.plot.right) / 2);
    expect(geometry.areaPath).toBe('');
    expect(geometry.xLabels).toHaveLength(1);
    expect(geometry.xLabels[0]).toMatchObject({ label: '12-29', anchor: 'middle' });
  });

  it('空数据或无效尺寸返回 null', () => {
    expect(buildTrendChart([], today, '30d', 320, 190)).toBeNull();
    expect(buildTrendChart([{ dateKey: today, weight: 152 }], today, '7d', 0, 190)).toBeNull();
  });
});
