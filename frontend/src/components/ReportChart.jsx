import { BarChart, Bar, Tooltip, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { metricName } from './Analytics.jsx';
export function ReportChart({ report }) {
  const { metric, comparison } = report;
  if (comparison?.baseline == null || comparison.current == null) return null;
  const scale = metric.endsWith('_minor') ? 0.01 : metric.endsWith('_rate') ? 100 : 1;
  const unit = metric.endsWith('_rate')
    ? ' (%)'
    : metric.endsWith('_minor')
      ? ' (' + (report.currency || 'minor units') + ')'
      : '';
  const factor = !report.currency && metric.endsWith('_minor') ? 1 : scale;
  const data = [
    { period: 'Baseline', value: Number(comparison.baseline) * factor },
    { period: 'Current', value: Number(comparison.current) * factor },
  ];
  return (
    <figure aria-label={metricName(metric) + unit}>
      <figcaption>{metricName(metric) + unit}</figcaption>
      <ResponsiveContainer width="100%" height={145}>
        <BarChart data={data} layout="vertical">
          <XAxis type="number" />
          <YAxis type="category" dataKey="period" />
          <Tooltip />
          <Bar name={metricName(metric)} dataKey="value" fill="#465fc2" isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}
