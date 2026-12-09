import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  Stethoscope,
  Thermometer,
  XCircle,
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
  analyticsApi,
  dischargeApi,
  getApiErrorMessage,
  patientsApi,
} from '../../services/api';

export function DoctorDashboard() {
  const [overview, setOverview] = useState(null);
  const [eligiblePatients, setEligiblePatients] = useState([]);
  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [approvalNotes, setApprovalNotes] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadDetail = useCallback(async (patientId) => {
    if (!patientId) {
      setSelectedDetail(null);
      return;
    }
    setLoadingDetail(true);
    try {
      const detail = await patientsApi.getDetail(patientId);
      setSelectedDetail(detail);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load patient review details.'));
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const loadDoctorData = useCallback(
    async ({ resetSelection = false } = {}) => {
      setLoading(true);
      setError('');
      try {
        const [overviewRes, eligibleRes, patientsRes] = await Promise.all([
          analyticsApi.getOverview(),
          dischargeApi.listEligible(),
          patientsApi.list(),
        ]);
        const eligibleList = eligibleRes || [];
        setOverview(overviewRes);
        setEligiblePatients(eligibleList);
        setPatients((patientsRes || []).filter((p) => p.status !== 'discharged'));

        const nextId = resetSelection
          ? eligibleList[0]?.id || ''
          : selectedPatientId && eligibleList.some((p) => p.id === selectedPatientId)
            ? selectedPatientId
            : eligibleList[0]?.id || '';

        setSelectedPatientId(nextId);
        await loadDetail(nextId);
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to load clinical dashboard data.'));
      } finally {
        setLoading(false);
      }
    },
    [loadDetail, selectedPatientId]
  );

  useEffect(() => {
    loadDoctorData();
    // Initial dashboard mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApprove = async () => {
    if (!selectedDetail) return;
    setError('');
    setSuccessMsg('');
    setSubmittingDecision(true);
    try {
      const res = await dischargeApi.approve(
        selectedDetail.id,
        approvalNotes.trim()
      );
      setSuccessMsg(
        `Approved discharge for ${selectedDetail.full_name}.` +
          (res.bed_status === 'available'
            ? ' Assigned bed marked available and notifications sent to Admin and Nurse.'
            : ' Notifications sent to Admin and Nurse.')
      );
      setApprovalNotes('');
      setRejectReason('');
      await loadDoctorData({ resetSelection: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to approve discharge.'));
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleReject = async (event) => {
    event.preventDefault();
    if (!selectedDetail) return;
    if (rejectReason.trim().length < 3) {
      setError('A clinical reason (at least 3 characters) is required to reject discharge.');
      return;
    }

    setError('');
    setSuccessMsg('');
    setSubmittingDecision(true);
    try {
      await dischargeApi.reject(selectedDetail.id, rejectReason.trim());
      setSuccessMsg(
        `Rejected discharge for ${selectedDetail.full_name} and returned patient to admitted status.`
      );
      setApprovalNotes('');
      setRejectReason('');
      await loadDoctorData({ resetSelection: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to reject discharge.'));
    } finally {
      setSubmittingDecision(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Doctor Clinical Dashboard"
        description="Discharge review queue for patients completing 3 consecutive qualifying fever-free days."
        actions={
          <Button
            variant="secondary"
            onClick={() => loadDoctorData()}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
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
          title="Active Patients"
          value={loading ? '...' : overview?.active_patients ?? 0}
          subtitle="Currently admitted in wards"
          icon={Stethoscope}
          badge={<Badge variant="navy">Live Census</Badge>}
        />
        <StatCard
          title="Fever Readings"
          value={loading ? '...' : overview?.fever_alerts_count ?? 0}
          subtitle="Total readings >= 38.0°C"
          icon={Thermometer}
          badge={<Badge variant="rose">Threshold 38.0°C</Badge>}
        />
        <StatCard
          title="Eligible for Review"
          value={loading ? '...' : eligiblePatients.length}
          subtitle="3 consecutive qualifying days"
          icon={Activity}
          badge={<Badge variant="teal">Awaiting Decision</Badge>}
        />
        <StatCard
          title="Occupied / Total Beds"
          value={
            loading
              ? '...'
              : `${overview?.occupied_beds ?? 0} / ${overview?.total_beds ?? 0}`
          }
          subtitle="Hospital capacity"
          icon={ClipboardCheck}
          badge={<Badge variant="neutral">Live Capacity</Badge>}
        />
      </div>

      <Card>
        <CardHeader
          title={`Patients Eligible for Discharge Review (${eligiblePatients.length})`}
          subtitle="Patients with 3 consecutive qualifying fever-free days awaiting doctor approval"
        />
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <th className="pb-2.5 font-medium">Patient / MRN</th>
                  <th className="pb-2.5 font-medium">Ward &amp; Bed</th>
                  <th className="pb-2.5 font-medium">Assigned Nurse</th>
                  <th className="pb-2.5 font-medium">Latest Temp</th>
                  <th className="pb-2.5 font-medium">Qualifying Streak</th>
                  <th className="pb-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eligiblePatients.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-sm text-slate-500"
                    >
                      {loading
                        ? 'Loading eligible patients...'
                        : 'No patients currently awaiting discharge review.'}
                    </td>
                  </tr>
                ) : (
                  eligiblePatients.map((p) => (
                    <tr
                      key={p.id}
                      className={
                        selectedPatientId === p.id ? 'bg-teal-50/50' : undefined
                      }
                    >
                      <td className="py-2.5 pr-3">
                        <span className="font-medium text-slate-900">
                          {p.full_name}
                        </span>
                        <p className="text-xs text-slate-500">{p.mrn}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {p.bed_number ? `${p.bed_number} (${p.ward})` : 'Unassigned'}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600">
                        {p.assigned_nurse_name || 'Unassigned'}
                      </td>
                      <td className="py-2.5 pr-3">
                        {p.latest_temperature != null ? (
                          <Badge variant="teal">
                            {Number(p.latest_temperature).toFixed(1)}°C
                          </Badge>
                        ) : (
                          '--'
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant="teal">
                          {p.recovery.streak_days} / {p.recovery.required_days} days
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            variant={
                              selectedPatientId === p.id ? 'primary' : 'accent'
                            }
                            className="px-2.5 py-1 text-xs"
                            onClick={() => {
                              setSelectedPatientId(p.id);
                              setApprovalNotes('');
                              setRejectReason('');
                              loadDetail(p.id);
                            }}
                          >
                            {selectedPatientId === p.id ? 'Reviewing' : 'Review'}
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

      {selectedPatientId && (
        <div className="space-y-6">
          {loadingDetail || !selectedDetail ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-slate-500">
                Loading patient temperature history and recovery progress...
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader
                  title={`Discharge Decision — ${selectedDetail.full_name} (${selectedDetail.mrn})`}
                  subtitle={`${
                    selectedDetail.bed_number
                      ? `Bed ${selectedDetail.bed_number} (${selectedDetail.ward})`
                      : 'Unassigned Bed'
                  } | Nurse: ${selectedDetail.assigned_nurse_name || 'Unassigned'}`}
                  action={<PatientStatusBadge status={selectedDetail.status} />}
                />
                <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="space-y-3 rounded-lg border border-teal-200 bg-teal-50/40 p-4">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-teal-900">
                      <CheckCircle2 className="h-4 w-4 text-teal-600" />
                      Approve Discharge
                    </h4>
                    <p className="text-xs text-slate-600">
                      Marks patient as discharged, releases assigned bed to
                      available status, and notifies Admin and Nurse.
                    </p>
                    <textarea
                      rows={2}
                      value={approvalNotes}
                      onChange={(e) => setApprovalNotes(e.target.value)}
                      placeholder="Optional discharge summary / instructions..."
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
                    />
                    <Button
                      variant="accent"
                      disabled={submittingDecision}
                      onClick={handleApprove}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {submittingDecision ? 'Processing...' : 'Approve Discharge'}
                    </Button>
                  </div>

                  <form
                    onSubmit={handleReject}
                    className="space-y-3 rounded-lg border border-rose-200 bg-rose-50/40 p-4"
                  >
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-rose-900">
                      <XCircle className="h-4 w-4 text-rose-600" />
                      Reject Discharge
                    </h4>
                    <p className="text-xs text-slate-600">
                      Records clinical reason and returns patient to admitted
                      status for continued monitoring.
                    </p>
                    <textarea
                      rows={2}
                      required
                      minLength={3}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Required clinical reason for rejecting discharge..."
                      className="block w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs focus:border-rose-600 focus:outline-none"
                    />
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={submittingDecision}
                      className="border-rose-300 text-rose-700 hover:bg-rose-50"
                    >
                      <XCircle className="h-4 w-4" />
                      {submittingDecision ? 'Processing...' : 'Reject Discharge'}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <Card className="lg:col-span-6">
                  <CardHeader
                    title="Temperature Trend"
                    subtitle="Patient Celsius readings with 38.0°C threshold"
                  />
                  <CardContent>
                    <TemperatureTrendChart
                      readings={selectedDetail.temperature_history}
                    />
                  </CardContent>
                </Card>

                <div className="lg:col-span-6">
                  <RecoveryProgressCard recovery={selectedDetail.recovery} />
                </div>
              </div>

              <Card>
                <CardHeader
                  title={`Temperature History (${
                    selectedDetail.temperature_history?.length || 0
                  })`}
                />
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                          <th className="pb-2 font-medium">Date</th>
                          <th className="pb-2 font-medium">Slot</th>
                          <th className="pb-2 font-medium">Temp</th>
                          <th className="pb-2 font-medium">Site</th>
                          <th className="pb-2 font-medium">Recorded By</th>
                          <th className="pb-2 font-medium">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(selectedDetail.temperature_history || []).map((r) => (
                          <tr
                            key={r.id}
                            className={r.is_fever ? 'bg-rose-50/60' : undefined}
                          >
                            <td className="py-2 pr-3 text-xs font-medium text-slate-900">
                              {r.reading_date}
                            </td>
                            <td className="py-2 pr-3 text-xs capitalize text-slate-700">
                              {r.reading_slot}
                            </td>
                            <td className="py-2 pr-3">
                              <Badge variant={r.is_fever ? 'rose' : 'teal'}>
                                {Number(r.temperature_celsius).toFixed(1)}°C
                              </Badge>
                            </td>
                            <td className="py-2 pr-3 text-xs capitalize text-slate-600">
                              {r.measurement_site}
                            </td>
                            <td className="py-2 pr-3 text-xs text-slate-600">
                              {r.recorded_by_name || 'Staff'}
                            </td>
                            <td className="py-2 text-xs text-slate-500">
                              {r.notes || '--'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      <Card>
        <CardHeader
          title={`All Active Ward Patients (${patients.length})`}
          subtitle="Click Inspect to view complete patient profile"
        />
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <th className="pb-2.5 font-medium">Patient / MRN</th>
                  <th className="pb-2.5 font-medium">Bed</th>
                  <th className="pb-2.5 font-medium">Latest Temp</th>
                  <th className="pb-2.5 font-medium">Recovery Streak</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 text-right font-medium">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patients.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-sm text-slate-500"
                    >
                      {loading ? 'Loading patients...' : 'No active patients found.'}
                    </td>
                  </tr>
                ) : (
                  patients.map((p) => (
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
                        <Link
                          to={`/patients/${p.id}`}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-navy-900 hover:bg-slate-100"
                        >
                          Inspect
                        </Link>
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
