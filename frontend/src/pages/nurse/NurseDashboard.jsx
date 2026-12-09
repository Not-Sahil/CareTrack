import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  RefreshCw,
  Search,
  Thermometer,
  Users,
} from 'lucide-react';
import { PageHeader } from '../../components/common/PageHeader';
import { StatCard } from '../../components/common/StatCard';
import { RecoveryProgressCard } from '../../components/clinical/RecoveryProgressCard';
import { PatientStatusBadge } from '../../components/clinical/StatusBadge';
import { TemperatureTrendChart } from '../../components/clinical/TemperatureTrendChart';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import {
  getApiErrorMessage,
  patientsApi,
  temperaturesApi,
} from '../../services/api';

const SLOTS = [
  { value: 'morning', label: 'Morning (06:00 - 12:00)' },
  { value: 'afternoon', label: 'Afternoon (12:00 - 18:00)' },
  { value: 'evening', label: 'Evening (18:00 - 24:00)' },
];

export function NurseDashboard() {
  const [scope, setScope] = useState('assigned');
  const [patients, setPatients] = useState([]);
  const [pendingChecks, setPendingChecks] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [historyData, setHistoryData] = useState(null);

  const [readingDate, setReadingDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [readingSlot, setReadingSlot] = useState('morning');
  const [temperatureCelsius, setTemperatureCelsius] = useState('');
  const [measurementSite, setMeasurementSite] = useState('oral');
  const [notes, setNotes] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadNurseData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const assignedOnly = scope === 'assigned';
      const [patientsRes, pendingRes] = await Promise.all([
        patientsApi.list({ assigned_to_me: assignedOnly }),
        temperaturesApi.listPending({ assigned_to_me: assignedOnly }),
      ]);
      const activeList = (patientsRes || []).filter(
        (p) => p.status !== 'discharged'
      );
      setPatients(activeList);
      setPendingChecks(pendingRes || []);
      setSelectedPatientId((prev) => {
        if (prev && activeList.some((p) => p.id === prev)) return prev;
        return activeList[0]?.id || '';
      });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load nurse station data.'));
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    loadNurseData();
  }, [loadNurseData]);

  const loadSelectedHistory = useCallback(async (patientId) => {
    if (!patientId) {
      setHistoryData(null);
      return;
    }
    try {
      const res = await temperaturesApi.getPatientHistory(patientId);
      setHistoryData(res);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load patient temperature history.'));
    }
  }, []);

  useEffect(() => {
    loadSelectedHistory(selectedPatientId);
  }, [selectedPatientId, loadSelectedHistory]);

  const recordedSlotsForDate = useMemo(() => {
    const readings = historyData?.readings || [];
    return new Set(
      readings
        .filter((r) => r.reading_date === readingDate)
        .map((r) => r.reading_slot)
    );
  }, [historyData, readingDate]);

  useEffect(() => {
    if (recordedSlotsForDate.has(readingSlot)) {
      const nextAvailable = SLOTS.find((s) => !recordedSlotsForDate.has(s.value));
      if (nextAvailable) {
        setReadingSlot(nextAvailable.value);
      }
    }
  }, [recordedSlotsForDate, readingSlot]);

  const filteredPatients = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    if (!term) return patients;
    return patients.filter((p) =>
      [p.full_name, p.mrn, p.bed_number || '', p.ward || '']
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  }, [patients, searchQuery]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  const feverCount = useMemo(
    () => patients.filter((p) => p.latest_is_fever).length,
    [patients]
  );

  const reviewEligibleCount = useMemo(
    () => patients.filter((p) => p.recovery?.eligible_for_review).length,
    [patients]
  );

  const parsedTemp = Number(temperatureCelsius);
  const isFeverPreview =
    temperatureCelsius !== '' && !Number.isNaN(parsedTemp) && parsedTemp >= 38.0;

  const handleRecordTemperature = async (event) => {
    event.preventDefault();
    if (!selectedPatientId) {
      setError('Select a patient before recording a temperature.');
      return;
    }

    setError('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const result = await temperaturesApi.record({
        patient_id: selectedPatientId,
        temperature_celsius: Number(temperatureCelsius),
        reading_date: readingDate,
        reading_slot: readingSlot,
        measurement_site: measurementSite,
        notes: notes.trim() || null,
      });
      setHistoryData(result);
      setTemperatureCelsius('');
      setNotes('');
      setSuccessMsg(
        `Recorded ${Number(temperatureCelsius).toFixed(1)}°C (${readingSlot}) for ${
          selectedPatient?.full_name || 'patient'
        }.`
      );
      await loadNurseData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to record temperature reading.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nurse Station Dashboard"
        description="Assigned ward monitoring, scheduled temperature checks, and fever tracking."
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setScope('assigned')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  scope === 'assigned'
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Assigned Patients
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  scope === 'all'
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Active Patients
              </button>
            </div>
            <Button variant="secondary" onClick={loadNurseData} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2.5 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title={scope === 'assigned' ? 'Assigned Patients' : 'Active Patients'}
          value={loading ? '...' : patients.length}
          subtitle="Under active temperature monitoring"
          icon={Users}
          badge={<Badge variant="navy">Ward Roster</Badge>}
        />
        <StatCard
          title="Pending Checks Today"
          value={loading ? '...' : pendingChecks.length}
          subtitle="Patients with remaining slots today"
          icon={Clock}
          badge={<Badge variant="amber">Morning / Afternoon / Evening</Badge>}
        />
        <StatCard
          title="Active Fever Alerts"
          value={loading ? '...' : feverCount}
          subtitle="Latest reading >= 38.0°C"
          icon={Thermometer}
          badge={
            <Badge variant={feverCount > 0 ? 'rose' : 'teal'}>
              {feverCount > 0 ? 'Attention Required' : 'All Afebrile'}
            </Badge>
          }
        />
        <StatCard
          title="Eligible for Review"
          value={loading ? '...' : reviewEligibleCount}
          subtitle="3 consecutive qualifying days"
          icon={ClipboardCheck}
          badge={<Badge variant="teal">Doctor Review Queue</Badge>}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader
            title="Record Scheduled Temperature"
            subtitle="Celsius vitals entry with duplicate slot protection"
          />
          <CardContent>
            <form onSubmit={handleRecordTemperature} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Patient *
                </label>
                <select
                  required
                  value={selectedPatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                >
                  <option value="">Select patient...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.mrn}){p.bed_number ? ` — Bed ${p.bed_number}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Reading Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={readingDate}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setReadingDate(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Scheduled Slot *
                  </label>
                  <select
                    required
                    value={readingSlot}
                    onChange={(e) => setReadingSlot(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  >
                    {SLOTS.map((slot) => {
                      const alreadyRecorded = recordedSlotsForDate.has(slot.value);
                      return (
                        <option
                          key={slot.value}
                          value={slot.value}
                          disabled={alreadyRecorded}
                        >
                          {slot.label}
                          {alreadyRecorded ? ' (Recorded)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Temperature (°C) *
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="30.0"
                    max="45.0"
                    required
                    value={temperatureCelsius}
                    onChange={(e) => setTemperatureCelsius(e.target.value)}
                    placeholder="e.g. 36.8"
                    className={`mt-1 block w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                      isFeverPreview
                        ? 'border-rose-400 bg-rose-50/50 text-rose-900 focus:border-rose-600'
                        : 'border-slate-300 focus:border-teal-600'
                    }`}
                  />
                  {isFeverPreview && (
                    <p className="mt-1 text-xs font-medium text-rose-600">
                      Fever threshold (&ge; 38.0°C): resets recovery streak.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Measurement Site
                  </label>
                  <select
                    value={measurementSite}
                    onChange={(e) => setMeasurementSite(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  >
                    <option value="oral">Oral</option>
                    <option value="tympanic">Tympanic</option>
                    <option value="temporal">Temporal</option>
                    <option value="axillary">Axillary</option>
                    <option value="rectal">Rectal</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Clinical Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Observations, antipyretics given, or symptom notes"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <Button
                type="submit"
                variant="accent"
                disabled={
                  submitting ||
                  !selectedPatientId ||
                  recordedSlotsForDate.size >= SLOTS.length
                }
                className="w-full"
              >
                {recordedSlotsForDate.size >= SLOTS.length
                  ? 'All 3 Slots Recorded for This Date'
                  : submitting
                    ? 'Saving Reading...'
                    : 'Save Temperature Reading'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader
            title={`Pending Temperature Checks Today (${pendingChecks.length})`}
            subtitle="Patients with remaining scheduled temperature slots today"
          />
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                    <th className="pb-2.5 font-medium">Patient</th>
                    <th className="pb-2.5 font-medium">Bed</th>
                    <th className="pb-2.5 font-medium">Pending Slots</th>
                    <th className="pb-2.5 font-medium">Latest Temp</th>
                    <th className="pb-2.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingChecks.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-8 text-center text-sm text-slate-500"
                      >
                        No pending temperature checks for this roster today.
                      </td>
                    </tr>
                  ) : (
                    pendingChecks.map((item) => (
                      <tr key={item.patient_id}>
                        <td className="py-2.5 pr-3">
                          <Link
                            to={`/patients/${item.patient_id}`}
                            className="font-medium text-navy-900 hover:underline"
                          >
                            {item.full_name}
                          </Link>
                          <p className="text-xs text-slate-500">{item.mrn}</p>
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-600">
                          {item.bed_number || 'Unassigned'}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="flex flex-wrap gap-1">
                            {item.pending_slots.map((slot) => (
                              <Badge key={slot} variant="amber" className="capitalize">
                                {slot}
                              </Badge>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          {item.latest_temperature != null ? (
                            <Badge variant={item.latest_is_fever ? 'rose' : 'teal'}>
                              {Number(item.latest_temperature).toFixed(1)}°C
                            </Badge>
                          ) : (
                            <span className="text-xs text-slate-400">--</span>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          <Button
                            variant="secondary"
                            className="px-2.5 py-1 text-xs"
                            onClick={() => {
                              setSelectedPatientId(item.patient_id);
                              setReadingDate(item.reading_date);
                              setReadingSlot(item.pending_slots[0]);
                            }}
                          >
                            Log {item.pending_slots[0]}
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {selectedPatient && historyData && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardHeader
                title={`Temperature Trend — ${selectedPatient.full_name}`}
                subtitle="38.0°C fever threshold reference line"
                action={
                  <Link
                    to={`/patients/${selectedPatient.id}`}
                    className="text-xs font-medium text-teal-700 hover:underline"
                  >
                    Open Full Profile
                  </Link>
                }
              />
              <CardContent>
                <TemperatureTrendChart readings={historyData.readings} />
              </CardContent>
            </Card>

            <div className="lg:col-span-6">
              <RecoveryProgressCard recovery={historyData.recovery} />
            </div>
          </div>

          <Card>
            <CardHeader
              title={`Temperature History — ${selectedPatient.full_name}`}
              subtitle="Fever readings (38.0°C or above) are highlighted"
            />
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                      <th className="pb-2.5 font-medium">Date</th>
                      <th className="pb-2.5 font-medium">Slot</th>
                      <th className="pb-2.5 font-medium">Temperature</th>
                      <th className="pb-2.5 font-medium">Site</th>
                      <th className="pb-2.5 font-medium">Recorded By</th>
                      <th className="pb-2.5 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyData.readings.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-6 text-center text-sm text-slate-500"
                        >
                          No temperature readings recorded for this patient yet.
                        </td>
                      </tr>
                    ) : (
                      historyData.readings.map((r) => (
                        <tr
                          key={r.id}
                          className={r.is_fever ? 'bg-rose-50/60' : undefined}
                        >
                          <td className="py-2.5 pr-3 text-xs font-medium text-slate-900">
                            {r.reading_date}
                          </td>
                          <td className="py-2.5 pr-3 text-xs capitalize text-slate-700">
                            {r.reading_slot}
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge variant={r.is_fever ? 'rose' : 'teal'}>
                              {Number(r.temperature_celsius).toFixed(1)}°C
                              {r.is_fever ? ' (Fever)' : ''}
                            </Badge>
                          </td>
                          <td className="py-2.5 pr-3 text-xs capitalize text-slate-600">
                            {r.measurement_site}
                          </td>
                          <td className="py-2.5 pr-3 text-xs text-slate-600">
                            {r.recorded_by_name || 'Staff'}
                          </td>
                          <td className="py-2.5 text-xs text-slate-500">
                            {r.notes || '--'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader
          title={`Ward Patients (${filteredPatients.length})`}
          subtitle="Select a patient to view vitals or open full clinical profile"
          action={
            <div className="relative w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter patients..."
                className="block w-full rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs focus:border-teal-600 focus:outline-none"
              />
            </div>
          }
        />
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <th className="pb-2.5 font-medium">Patient</th>
                  <th className="pb-2.5 font-medium">Bed / Ward</th>
                  <th className="pb-2.5 font-medium">Latest Temp</th>
                  <th className="pb-2.5 font-medium">Recovery Streak</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPatients.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-6 text-center text-sm text-slate-500"
                    >
                      No patients match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredPatients.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-3">
                        <span className="font-medium text-slate-900">
                          {p.full_name}
                        </span>
                        <p className="text-xs text-slate-500">{p.mrn}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {p.bed_number ? `${p.bed_number} (${p.ward})` : 'Unassigned'}
                      </td>
                      <td className="py-2.5 pr-3">
                        {p.latest_temperature != null ? (
                          <Badge variant={p.latest_is_fever ? 'rose' : 'teal'}>
                            {Number(p.latest_temperature).toFixed(1)}°C
                          </Badge>
                        ) : (
                          <span className="text-xs text-slate-400">No readings</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-xs font-medium text-slate-700">
                        {p.recovery.progress_days} / {p.recovery.required_days} days
                      </td>
                      <td className="py-2.5 pr-3">
                        <PatientStatusBadge status={p.status} />
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            variant="secondary"
                            className="px-2.5 py-1 text-xs"
                            onClick={() => setSelectedPatientId(p.id)}
                          >
                            Monitor
                          </Button>
                          <Link
                            to={`/patients/${p.id}`}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-navy-900 hover:bg-slate-100"
                          >
                            Profile
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
