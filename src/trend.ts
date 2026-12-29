// 体重趋势领域模块：按时间范围筛选体重记录、生成统计摘要并计算折线图坐标；不负责界面渲染或数据存储。
import { buildRecentDateKeys, formatShortDate, toDateKey, type RecordsMap } from './records';

export type TrendRange = '7d' | '30d' | '90d' | 'all';

export type TrendRangeOption = {
  key: TrendRange;
  label: string;
  days: number | null;
};

export const TREND_RANGES: TrendRangeOption[] = [
  { key: '7d', label: '近7天', days: 7 },
  { key: '30d', label: '近30天', days: 30 },
  { key: '90d', label: '近90天', days: 90 },
  { key: 'all', label: '全部', days: null },
];

export const DEFAULT_TREND_RANGE: TrendRange = '30d';

export type WeightPoint = {
  dateKey: string;
  weight: number;
};

export type WeightSummary = {
  first: WeightPoint;
  latest: WeightPoint;
  change: number;
  average: number;
  min: number;
  max: number;
  count: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function getRangeOption(range: TrendRange): TrendRangeOption {
  return TREND_RANGES.find((option) => option.key === range) ?? TREND_RANGES[1];
}

function rangeStartKey(today: string, days: number): string {
  const keys = buildRecentDateKeys(today, days);
  return keys[keys.length - 1];
}

// 筛选 [today - days + 1, today] 内的体重记录（“全部”不设起始下限），按日期从早到晚排列
export function collectWeightPoints(
  records: RecordsMap,
  today: string,
  range: TrendRange,
): WeightPoint[] {
  const option = getRangeOption(range);
  const startKey = option.days === null ? '' : rangeStartKey(today, option.days);
  const points: WeightPoint[] = [];
  for (const [dateKey, record] of Object.entries(records)) {
    if (dateKey > today || (startKey !== '' && dateKey < startKey)) continue;
    const weight = record?.weight;
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) continue;
    points.push({ dateKey, weight });
  }
  return points.sort((a, b) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : 0));
}

export function summarizeWeights(points: WeightPoint[]): WeightSummary | null {
  if (points.length === 0) return null;
  let sum = 0;
  let min = points[0].weight;
  let max = points[0].weight;
  for (const point of points) {
    sum += point.weight;
    if (point.weight < min) min = point.weight;
    if (point.weight > max) max = point.weight;
  }
  const first = points[0];
  const latest = points[points.length - 1];
  return {
    first,
    latest,
    change: round1(latest.weight - first.weight),
    average: round1(sum / points.length),
    min,
    max,
    count: points.length,
  };
}

export function formatWeightChange(change: number): string {
  const rounded = round1(change);
  if (rounded === 0) return '0.0';
  return `${rounded > 0 ? '+' : '-'}${Math.abs(rounded).toFixed(1)}`;
}

function dayNumber(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
}

function getTrendDomain(
  points: WeightPoint[],
  today: string,
  range: TrendRange,
): { startKey: string; endKey: string } {
  const option = getRangeOption(range);
  if (option.days !== null) {
    return { startKey: rangeStartKey(today, option.days), endKey: today };
  }
  if (points.length === 0) return { startKey: today, endKey: today };
  return { startKey: points[0].dateKey, endKey: points[points.length - 1].dateKey };
}

function niceStep(rawSpan: number, intervals: number): number {
  const raw = rawSpan / intervals;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

export type ChartPoint = WeightPoint & { x: number; y: number };
export type ChartYTick = { value: number; y: number; label: string };
export type ChartXLabel = { x: number; label: string; anchor: 'start' | 'middle' | 'end' };

export type TrendChartGeometry = {
  width: number;
  height: number;
  plot: { left: number; right: number; top: number; bottom: number };
  points: ChartPoint[];
  linePath: string;
  areaPath: string;
  yTicks: ChartYTick[];
  xLabels: ChartXLabel[];
};

// 生成折线图几何数据：固定时间范围使用整段窗口作为横轴，“全部”使用最早到最新记录日期作为横轴
export function buildTrendChart(
  points: WeightPoint[],
  today: string,
  range: TrendRange,
  width: number,
  height: number,
): TrendChartGeometry | null {
  if (points.length === 0 || width <= 0 || height <= 0) return null;

  const plot = { left: 44, right: width - 10, top: 12, bottom: height - 26 };
  const plotWidth = Math.max(0, plot.right - plot.left);
  const plotHeight = Math.max(0, plot.bottom - plot.top);
  const domain = getTrendDomain(points, today, range);
  const startDay = dayNumber(domain.startKey);
  const endDay = dayNumber(domain.endKey);
  const daySpan = endDay - startDay;

  const pointX = (dateKey: string): number => {
    if (daySpan <= 0) return plot.left + plotWidth / 2;
    const ratio = Math.min(1, Math.max(0, (dayNumber(dateKey) - startDay) / daySpan));
    return plot.left + ratio * plotWidth;
  };

  const weights = points.map((point) => point.weight);
  const min = Math.min(...weights);
  const max = Math.max(...weights);
  const baseSpan = Math.max(max - min, 1);
  const lowRaw = min - baseSpan * 0.2;
  const highRaw = max + baseSpan * 0.2;
  const step = niceStep(highRaw - lowRaw, 3);
  const low = Math.floor(lowRaw / step) * step;
  const high = Math.ceil(highRaw / step) * step;
  const tickCount = Math.max(1, Math.round((high - low) / step));

  const yTicks: ChartYTick[] = [];
  for (let i = 0; i <= tickCount; i += 1) {
    const value = Math.round((low + step * i) * 100) / 100;
    const y = plot.top + ((high - value) / (high - low)) * plotHeight;
    const label = step >= 1 ? String(Math.round(value)) : value.toFixed(1);
    yTicks.push({ value, y, label });
  }

  const chartPoints: ChartPoint[] = points.map((point) => ({
    ...point,
    x: pointX(point.dateKey),
    y: plot.top + ((high - point.weight) / (high - low)) * plotHeight,
  }));

  const linePath = chartPoints
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(' ');
  const lastPoint = chartPoints[chartPoints.length - 1];
  const areaPath =
    chartPoints.length > 1
      ? `${linePath} L ${lastPoint.x.toFixed(2)} ${plot.bottom} L ${chartPoints[0].x.toFixed(2)} ${plot.bottom} Z`
      : '';

  let xLabels: ChartXLabel[];
  if (domain.startKey === domain.endKey) {
    xLabels = [
      { x: plot.left + plotWidth / 2, label: formatShortDate(domain.startKey), anchor: 'middle' },
    ];
  } else {
    const middleDay = Math.round((startDay + endDay) / 2);
    const middleDate = new Date(middleDay * DAY_MS);
    const middleKey = toDateKey({
      year: middleDate.getUTCFullYear(),
      month: middleDate.getUTCMonth() + 1,
      day: middleDate.getUTCDate(),
    });
    xLabels = [
      { x: plot.left, label: formatShortDate(domain.startKey), anchor: 'start' },
      { x: plot.left + plotWidth / 2, label: formatShortDate(middleKey), anchor: 'middle' },
      { x: plot.right, label: formatShortDate(domain.endKey), anchor: 'end' },
    ];
  }

  return {
    width,
    height,
    plot,
    points: chartPoints,
    linePath,
    areaPath,
    yTicks,
    xLabels,
  };
}
