import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Card, CardContent, CardHeader } from '../ui/Card';

const DAY_STATUS_CONFIG = {
  qualifying: { label: 'Qualifying Day', variant: 'teal' },
  fever: { label: 'Fever Reset', variant: 'rose' },
  incomplete: { label: 'Missing Readings', variant: 'amber' },
  in_progress: { label: 'In Progress', variant: 'neutral' },
};

export function RecoveryProgressCard({ recovery }) {
  if (!recovery) return null;

  const progressPct = Math.min(
    100,
    Math.round(((recovery.progress_days || 0) / (recovery.required_days || 3)) * 100)
  );

  return (
    <Card>
      <CardHeader
        title="Recovery Tracking &amp; Doctor Review Eligibility"
        subtitle={`Requires ${recovery.required_days} consecutive qualifying days (${recovery.required_readings_per_day} checks/day below ${recovery.fever_threshold_celsius.toFixed(1)}°C)`}
        action={
          recovery.eligible_for_review ? (
            <Badge variant="teal">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Eligible for Doctor Review
            </Badge>
          ) : (
            <Badge variant="navy">
              <Clock className="h-3.5 w-3.5" />
              {recovery.progress_days} / {recovery.required_days} Qualifying Days
            </Badge>
          )
        }
      />
      <CardContent className="space-y-4">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700">
              {recovery.summary_message}
            </span>
            <span className="font-semibold text-navy-900">{progressPct}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${
                recovery.eligible_for_review ? 'bg-teal-600' : 'bg-navy-900'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {recovery.fever_count > 0 && (
          <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>
              {recovery.fever_count} fever reading(s) recorded
              {recovery.last_fever_temp != null
                ? ` — latest ${Number(recovery.last_fever_temp).toFixed(1)}°C`
                : ''}
              . Any fever recurrence (&ge; 38.0°C) resets the recovery streak.
            </span>
          </div>
        )}

        {recovery.daily_breakdown?.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2 font-medium">Date</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 font-medium">Recorded Slots</th>
                  <th className="pb-2 font-medium">Missing Slots</th>
                  <th className="pb-2 font-medium">Max Temp</th>
                  <th className="pb-2 font-medium">Streak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recovery.daily_breakdown.map((day) => {
                  const cfg =
                    DAY_STATUS_CONFIG[day.status] || DAY_STATUS_CONFIG.in_progress;
                  return (
                    <tr key={day.date}>
                      <td className="py-2 font-medium text-slate-900">{day.date}</td>
                      <td className="py-2">
                        <Badge variant={cfg.variant}>{cfg.label}</Badge>
                      </td>
                      <td className="py-2 capitalize text-slate-600">
                        {day.recorded_slots.length
                          ? day.recorded_slots.join(', ')
                          : 'None'}
                      </td>
                      <td className="py-2 capitalize text-slate-500">
                        {day.missing_slots.length
                          ? day.missing_slots.join(', ')
                          : 'None'}
                      </td>
                      <td className="py-2 font-medium">
                        {day.max_temp_celsius != null ? (
                          <span
                            className={
                              day.has_fever ? 'text-rose-600' : 'text-slate-700'
                            }
                          >
                            {Number(day.max_temp_celsius).toFixed(1)}°C
                          </span>
                        ) : (
                          '--'
                        )}
                      </td>
                      <td className="py-2 font-semibold text-navy-900">
                        {day.streak_after_day}d
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

