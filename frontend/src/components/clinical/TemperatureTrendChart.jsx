import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function CustomDot(props) {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null) return null;
  const isFever = payload?.is_fever;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={isFever ? 5 : 4}
      fill={isFever ? '#e11d48' : '#0d9488'}
      stroke="#ffffff"
      strokeWidth={1.5}
    />
  );
}

export function TemperatureTrendChart({ readings = [], height = 250 }) {
  if (!readings.length) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 text-sm text-slate-500">
        No temperature readings recorded yet.
      </div>
    );
  }

  const chartData = [...readings]
    .sort((a, b) =>
      String(a.recorded_at || a.reading_date).localeCompare(
        String(b.recorded_at || b.reading_date)
      )
    )
    .map((item) => ({
      label: `${item.reading_date?.slice(5) || ''} ${item.reading_slot?.slice(0, 3) || ''}`.trim(),
      temperature: Number(item.temperature_celsius),
      is_fever: Boolean(item.is_fever),
      slot: item.reading_slot,
      date: item.reading_date,
    }));

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
          <YAxis
            stroke="#64748b"
            fontSize={11}
            domain={[35, 41]}
            tickFormatter={(v) => `${v}°C`}
          />
          <Tooltip
            formatter={(value) => [`${Number(value).toFixed(1)} °C`, 'Temperature']}
            labelFormatter={(label, payload) => {
              const row = payload?.[0]?.payload;
              return row ? `${row.date} (${row.slot})` : label;
            }}
          />
          <ReferenceLine
            y={38}
            stroke="#e11d48"
            strokeDasharray="4 4"
            label={{
              value: 'Fever 38.0°C',
              position: 'insideTopRight',
              fill: '#e11d48',
              fontSize: 11,
            }}
          />
          <Line
            type="monotone"
            dataKey="temperature"
            stroke="#0f2942"
            strokeWidth={2}
            dot={<CustomDot />}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

