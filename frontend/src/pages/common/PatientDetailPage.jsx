import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BedDouble,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  Stethoscope,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '../../components/common/PageHeader';
import { RecoveryProgressCard } from '../../components/clinical/RecoveryProgressCard';
import {
  BedStatusBadge,
  PatientStatusBadge,
} from '../../components/clinical/StatusBadge';
import { TemperatureTrendChart } from '../../components/clinical/TemperatureTrendChart';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { useAuth } from '../../hooks/useAuth';
import {
  dischargeApi,
  getApiErrorMessage,
  patientsApi,
} from '../../services/api';
import { ROLE_HOME_ROUTES, ROLES } from '../../utils/constants';

export function PatientDetailPage() {
  const { patientId } = useParams();
  const { user } = useAuth();
  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [decisionMessage, setDecisionMessage] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const loadPatient = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await patientsApi.getDetail(patientId);
      setPatient(data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load patient profile.'));
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    loadPatient();
  }, [loadPatient]);

  const backRoute = ROLE_HOME_ROUTES[user?.role] || '/';
  const canDoctorDecide =
    user?.role === ROLES.DOCTOR &&
    patient?.status !== 'discharged' &&
    Boolean(patient?.recovery?.eligible_for_review);

  const handleApproveDischarge = async () => {
    setError('');
    setDecisionMessage('');
    setSubmittingDecision(true);
    try {
      await dischargeApi.approve(patient.id, '');
      setDecisionMessage('Discharge approved. Bed released and notifications sent.');
      await loadPatient();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to approve discharge.'));
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleRejectDischarge = async (event) => {
    event.preventDefault();
    if (rejectReason.trim().length < 3) {
      setError('A clinical reason (at least 3 characters) is required to reject discharge.');
      return;
    }
    setError('');
    setDecisionMessage('');
    setSubmittingDecision(true);
    try {
      await dischargeApi.reject(patient.id, rejectReason.trim());
      setRejectReason('');
      setDecisionMessage('Discharge rejected and patient returned to admitted status.');
      await loadPatient();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to reject discharge.'));
    } finally {
      setSubmittingDecision(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-teal-600" />
          <p className="mt-3 text-sm text-slate-500">Loading patient profile...</p>
        </div>
      </div>
    );
  }

  if (error || !patient) {
    return (
      <div className="space-y-4">
        <Link
          to={backRoute}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-navy-900 hover:text-teal-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error || 'Patient not found.'}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          to={backRoute}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-navy-900 hover:text-teal-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
        <Button variant="secondary" onClick={loadPatient}>
          <RefreshCw className="h-4 w-4" />
          Refresh Profile
        </Button>
      </div>

      <PageHeader
        title={patient.full_name}
        description={`MRN: ${patient.mrn} | DOB: ${patient.date_of_birth} | Gender: ${
          patient.gender || 'unspecified'
        }`}
        actions={<PatientStatusBadge status={patient.status} />}
      />

      {decisionMessage && (
        <div className="flex items-center gap-2.5 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
          <span>{decisionMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-start gap-3">
            <Calendar className="mt-0.5 h-5 w-5 text-teal-600" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Admission Date
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {new Date(patient.admission_date).toLocaleString()}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start gap-3">
            <BedDouble className="mt-0.5 h-5 w-5 text-teal-600" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Ward &amp; Bed
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {patient.bed_number
                  ? `${patient.bed_number} — ${patient.ward}`
                  : 'Unassigned'}
              </p>
              {patient.bed_status && (
                <div className="mt-1">
                  <BedStatusBadge status={patient.bed_status} />
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start gap-3">
            <UserCheck className="mt-0.5 h-5 w-5 text-teal-600" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Assigned Nurse
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {patient.assigned_nurse_name || 'Unassigned'}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start gap-3">
            <Stethoscope className="mt-0.5 h-5 w-5 text-teal-600" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Assigned Doctor &amp; Review
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {patient.assigned_doctor_name || 'Unassigned'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Discharge Review:{' '}
                <span className="font-medium capitalize text-slate-700">
                  {patient.discharge_review?.status?.replace(/_/g, ' ') ||
                    'Not Eligible'}
                </span>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {(patient.diagnosis || patient.notes) && (
        <Card>
          <CardHeader title="Clinical Summary" />
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Admission Diagnosis
              </p>
              <p className="mt-1 text-sm text-slate-800">
                {patient.diagnosis || 'None recorded'}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Intake Notes
              </p>
              <p className="mt-1 text-sm text-slate-800">
                {patient.notes || 'None recorded'}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <RecoveryProgressCard recovery={patient.recovery} />
        </div>

        <Card className="lg:col-span-5">
          <CardHeader
            title="Fever Alerts &amp; Discharge Review Status"
            subtitle="Clinical safety alerts (>= 38.0°C) and Stage 4 review queue status"
          />
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  <ClipboardCheck className="h-4 w-4 text-teal-600" />
                  Discharge Review Status
                </span>
                <Badge
                  variant={
                    patient.recovery?.eligible_for_review ? 'teal' : 'neutral'
                  }
                >
                  {patient.discharge_review?.status?.replace(/_/g, ' ') ||
                    'Not Eligible'}
                </Badge>
              </div>
              <p className="mt-2 text-xs text-slate-600">
                {patient.discharge_review?.clinical_notes ||
                  'Pending 3 consecutive qualifying fever-free days.'}
              </p>

              {canDoctorDecide && (
                <div className="mt-4 space-y-3 border-t border-slate-200 pt-3">
                  <Button
                    variant="accent"
                    disabled={submittingDecision}
                    onClick={handleApproveDischarge}
                    className="w-full"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Discharge
                  </Button>

                  <form onSubmit={handleRejectDischarge} className="space-y-2">
                    <textarea
                      rows={2}
                      required
                      minLength={3}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Required clinical reason for rejection..."
                      className="block w-full rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs focus:border-rose-600 focus:outline-none"
                    />
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={submittingDecision}
                      className="w-full border-rose-300 text-rose-700 hover:bg-rose-50"
                    >
                      <XCircle className="h-4 w-4" />
                      Reject Discharge
                    </Button>
                  </form>
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                Fever Alerts ({patient.fever_alerts?.length || 0})
              </h4>
              {!patient.fever_alerts?.length ? (
                <p className="text-xs text-slate-500">
                  No fever readings (&ge; 38.0°C) recorded.
                </p>
              ) : (
                <div className="space-y-2">
                  {patient.fever_alerts.slice(0, 5).map((alert) => (
                    <div
                      key={alert.id}
                      className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-rose-800">
                          {Number(alert.temperature_celsius).toFixed(1)}°C
                        </span>
                        <span className="ml-2 capitalize text-rose-700">
                          {alert.reading_date} ({alert.reading_slot})
                        </span>
                      </div>
                      <span className="text-rose-600">
                        {alert.recorded_by_name || 'Staff'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Temperature Trend"
          subtitle="Chronological Celsius readings with 38.0°C fever threshold"
        />
        <CardContent>
          <TemperatureTrendChart readings={patient.temperature_history} height={280} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={`Temperature History (${patient.temperature_history?.length || 0})`}
          subtitle="Complete vitals audit log"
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
                {!patient.temperature_history?.length ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-6 text-center text-sm text-slate-500"
                    >
                      No temperature readings recorded yet.
                    </td>
                  </tr>
                ) : (
                  patient.temperature_history.map((r) => (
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
  );
}

