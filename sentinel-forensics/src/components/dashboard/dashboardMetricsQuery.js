import { base44 } from '@/api/base44Client';

export function dashboardMetricsQuery(filters = {}, refreshKey) {
  const payload = { time_range: filters.timeRange ?? filters.time_range ?? '7d' };
  const severity = filters.severity ?? filters.severity_filter;
  if (severity && severity !== 'all') payload.severity_filter = severity;
  for (const key of ['device_ids', 'case_ids', 'policy_ids']) {
    if (Array.isArray(filters[key])) payload[key] = filters[key];
  }

  const queryKey = ['dashboard-metrics', payload];
  if (refreshKey !== undefined) queryKey.push(refreshKey);
  return {
    queryKey,
    async queryFn() {
      const { data } = await base44.functions.invoke('dashboardMetrics', payload);
      return data;
    }
  };
}
