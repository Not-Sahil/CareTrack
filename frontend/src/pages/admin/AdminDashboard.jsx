import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  BedDouble,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { PageHeader } from '../../components/common/PageHeader';
import { StatCard } from '../../components/common/StatCard';
import {
  BedStatusBadge,
  PatientStatusBadge,
} from '../../components/clinical/StatusBadge';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import {
  analyticsApi,
  bedsApi,
  getApiErrorMessage,
  patientsApi,
} from '../../services/api';

const INITIAL_PATIENT_FORM = {
  mrn: '',
  full_name: '',
  date_of_birth: '',
  gender: 'unspecified',
  bed_id: '',
  assigned_nurse_id: '',
  assigned_doctor_id: '',
  diagnosis: '',
  notes: '',
};

export function AdminDashboard() {
  const [overview, setOverview] = useState(null);
  const [bedsData, setBedsData] = useState({ summary: null, beds: [] });
  const [patients, setPatients] = useState([]);
  const [staff, setStaff] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [patientStatusFilter, setPatientStatusFilter] = useState('');
  const [patientWardFilter, setPatientWardFilter] = useState('');

  const [bedStatusFilter, setBedStatusFilter] = useState('all');
  const [bedWardFilter, setBedWardFilter] = useState('all');

  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [patientForm, setPatientForm] = useState(INITIAL_PATIENT_FORM);
  const [submittingPatient, setSubmittingPatient] = useState(false);

  const [assigningPatient, setAssigningPatient] = useState(null);
  const [selectedBedId, setSelectedBedId] = useState('');
  const [assigningBed, setAssigningBed] = useState(false);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [overviewRes, bedsRes, patientsRes, staffRes] = await Promise.all([
        analyticsApi.getOverview(),
        bedsApi.list(),
        patientsApi.list(),
        patientsApi.listStaff(),
      ]);
      setOverview(overviewRes);
      setBedsData(bedsRes);
      setPatients(patientsRes);
      setStaff(staffRes);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load hospital operations data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const availableBeds = useMemo(
    () => (bedsData.beds || []).filter((bed) => bed.status === 'available'),
    [bedsData.beds]
  );

  const wards = useMemo(() => {
    const unique = new Set((bedsData.beds || []).map((b) => b.ward));
    return Array.from(unique).sort();
  }, [bedsData.beds]);

  const nurses = useMemo(
    () => staff.filter((member) => member.role === 'nurse'),
    [staff]
  );
  const doctors = useMemo(
    () => staff.filter((member) => member.role === 'doctor'),
    [staff]
  );

  const filteredPatients = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return patients.filter((p) => {
      if (patientStatusFilter && p.status !== patientStatusFilter) return false;
      if (patientWardFilter && p.ward !== patientWardFilter) return false;
      if (!term) return true;
      return [p.full_name, p.mrn, p.bed_number || '', p.diagnosis || '']
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [patients, searchQuery, patientStatusFilter, patientWardFilter]);

  const filteredBeds = useMemo(() => {
    return (bedsData.beds || []).filter((bed) => {
      if (bedStatusFilter !== 'all' && bed.status !== bedStatusFilter) {
        return false;
      }
      if (bedWardFilter !== 'all' && bed.ward !== bedWardFilter) {
        return false;
      }
      return true;
    });
  }, [bedsData.beds, bedStatusFilter, bedWardFilter]);

  const handleRegisterPatient = async (event) => {
    event.preventDefault();
    setError('');
    setSuccessMsg('');
    setSubmittingPatient(true);
    try {
      const payload = {
        ...patientForm,
        bed_id: patientForm.bed_id || null,
        assigned_nurse_id: patientForm.assigned_nurse_id || null,
        assigned_doctor_id: patientForm.assigned_doctor_id || null,
        diagnosis: patientForm.diagnosis.trim() || null,
        notes: patientForm.notes.trim() || null,
      };
      const created = await patientsApi.register(payload);
      setSuccessMsg(
        `Registered patient ${created.full_name} (${created.mrn})${
          created.bed_number ? ` in Bed ${created.bed_number}` : ''
        }.`
      );
      setPatientForm(INITIAL_PATIENT_FORM);
      setShowRegisterForm(false);
      await loadDashboardData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to register patient.'));
    } finally {
      setSubmittingPatient(false);
    }
  };

  const handleAssignBed = async (event) => {
    event.preventDefault();
    if (!assigningPatient || !selectedBedId) return;
    setError('');
    setSuccessMsg('');
    setAssigningBed(true);
    try {
      const updated = await patientsApi.assignBed(assigningPatient.id, selectedBedId);
      setSuccessMsg(
        `Assigned ${updated.full_name} to Bed ${updated.bed_number} (${updated.ward}).`
      );
      setAssigningPatient(null);
      setSelectedBedId('');
      await loadDashboardData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to assign bed.'));
    } finally {
      setAssigningBed(false);
    }
  };

  const handleBedTurnover = async (bedId, nextStatus) => {
    setError('');
    setSuccessMsg('');
    try {
      const updated = await bedsApi.updateStatus(bedId, nextStatus);
      setSuccessMsg(`Bed ${updated.bed_number} marked as ${updated.status}.`);
      await loadDashboardData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update bed status.'));
    }
  };

  const summary = bedsData.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hospital Administration Dashboard"
        description="Patient registration, 74-bed capacity control, and ward monitoring overview."
        actions={
          <>
            <Button variant="secondary" onClick={loadDashboardData} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button
              variant="accent"
              onClick={() => setShowRegisterForm((prev) => !prev)}
            >
              <UserPlus className="h-4 w-4" />
              {showRegisterForm ? 'Close Registration' : 'Register Patient'}
            </Button>
          </>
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
        <div className="flex items-start justify-between gap-2.5 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            className="text-teal-700 hover:text-teal-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Hospital Beds"
          value={loading ? '...' : summary?.total ?? 0}
          subtitle={`${overview?.wards?.length ?? 0} clinical wards`}
          icon={BedDouble}
          badge={<Badge variant="navy">74-Bed Target</Badge>}
        />
        <StatCard
          title="Occupied Beds"
          value={loading ? '...' : summary?.occupied ?? 0}
          subtitle={`${overview?.active_patients ?? 0} active patients`}
          icon={Users}
          badge={<Badge variant="navy">Inpatient Care</Badge>}
        />
        <StatCard
          title="Available Beds"
          value={loading ? '...' : summary?.available ?? 0}
          subtitle="Ready for immediate admission"
          icon={CheckCircle2}
          badge={<Badge variant="teal">Open Capacity</Badge>}
        />
        <StatCard
          title="Discharged Beds"
          value={loading ? '...' : summary?.discharged ?? 0}
          subtitle={`${overview?.review_eligible_patients ?? 0} patients eligible for review`}
          icon={ClipboardCheck}
          badge={<Badge variant="amber">Turnover Queue</Badge>}
        />
      </div>

      {showRegisterForm && (
        <Card>
          <CardHeader
            title="Register New Patient"
            subtitle="Admit a patient and optionally assign an available bed and care team"
          />
          <CardContent>
            <form
              onSubmit={handleRegisterPatient}
              className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  MRN (Medical Record Number) *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={patientForm.mrn}
                  onChange={(e) =>
                    setPatientForm({ ...patientForm, mrn: e.target.value })
                  }
                  placeholder="e.g. MRN-2026-001"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={patientForm.full_name}
                  onChange={(e) =>
                    setPatientForm({ ...patientForm, full_name: e.target.value })
                  }
                  placeholder="Patient full name"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Date of Birth *
                </label>
                <input
                  type="date"
                  required
                  value={patientForm.date_of_birth}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) =>
                    setPatientForm({ ...patientForm, date_of_birth: e.target.value })
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Gender
                </label>
                <select
                  value={patientForm.gender}
                  onChange={(e) =>
                    setPatientForm({ ...patientForm, gender: e.target.value })
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                >
                  <option value="unspecified">Unspecified</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Assign Available Bed
                </label>
                <select
                  value={patientForm.bed_id}
                  onChange={(e) =>
                    setPatientForm({ ...patientForm, bed_id: e.target.value })
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                >
                  <option value="">Unassigned (assign later)</option>
                  {availableBeds.map((bed) => (
                    <option key={bed.id} value={bed.id}>
                      {bed.bed_number} — {bed.ward}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Assigned Nurse
                </label>
                <select
                  value={patientForm.assigned_nurse_id}
                  onChange={(e) =>
                    setPatientForm({
                      ...patientForm,
                      assigned_nurse_id: e.target.value,
                    })
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                >
                  <option value="">Select Nurse (optional)</option>
                  {nurses.map((nurse) => (
                    <option key={nurse.id} value={nurse.id}>
                      {nurse.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Assigned Doctor
                </label>
                <select
                  value={patientForm.assigned_doctor_id}
                  onChange={(e) =>
                    setPatientForm({
                      ...patientForm,
                      assigned_doctor_id: e.target.value,
                    })
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                >
                  <option value="">Select Doctor (optional)</option>
                  {doctors.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>
                      {doctor.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Admission Diagnosis
                </label>
                <input
                  type="text"
                  value={patientForm.diagnosis}
                  onChange={(e) =>
                    setPatientForm({ ...patientForm, diagnosis: e.target.value })
                  }
                  placeholder="e.g. Community-acquired pneumonia"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Clinical Notes
                </label>
                <input
                  type="text"
                  value={patientForm.notes}
                  onChange={(e) =>
                    setPatientForm({ ...patientForm, notes: e.target.value })
                  }
                  placeholder="Optional intake notes"
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="flex items-end gap-2 md:col-span-2 lg:col-span-3">
                <Button type="submit" variant="primary" disabled={submittingPatient}>
                  {submittingPatient ? 'Registering...' : 'Admit Patient'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setShowRegisterForm(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {assigningPatient && (
        <Card>
          <CardHeader
            title={`Assign Bed — ${assigningPatient.full_name} (${assigningPatient.mrn})`}
            subtitle={
              assigningPatient.bed_number
                ? `Currently in Bed ${assigningPatient.bed_number} (${assigningPatient.ward})`
                : 'Currently unassigned'
            }
          />
          <CardContent>
            <form
              onSubmit={handleAssignBed}
              className="flex flex-col gap-3 sm:flex-row sm:items-end"
            >
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-700">
                  Select Available Bed
                </label>
                <select
                  required
                  value={selectedBedId}
                  onChange={(e) => setSelectedBedId(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                >
                  <option value="">Choose an available bed...</option>
                  {availableBeds.map((bed) => (
                    <option key={bed.id} value={bed.id}>
                      {bed.bed_number} — {bed.ward}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" variant="accent" disabled={assigningBed}>
                {assigningBed ? 'Assigning...' : 'Confirm Bed Assignment'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setAssigningPatient(null);
                  setSelectedBedId('');
                }}
              >
                Cancel
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Ward Bed Capacity Distribution"
          subtitle="Live occupancy, availability, and discharged bed status across all wards"
        />
        <CardContent>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview?.wards || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="ward" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={12} allowDecimals={false} />
                <Tooltip />
                <Bar
                  dataKey="occupied"
                  name="Occupied"
                  stackId="a"
                  fill="#0f2942"
                />
                <Bar
                  dataKey="available"
                  name="Available"
                  stackId="a"
                  fill="#0d9488"
                />
                <Bar
                  dataKey="discharged"
                  name="Discharged"
                  stackId="a"
                  fill="#d97706"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={`Registered Patients (${filteredPatients.length})`}
          subtitle="Search by name, MRN, bed, or diagnosis and inspect recovery progress"
        />
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, MRN, bed..."
                className="block w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <select
              value={patientStatusFilter}
              onChange={(e) => setPatientStatusFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            >
              <option value="">All Patient Statuses</option>
              <option value="admitted">Admitted</option>
              <option value="under_review">Eligible for Review</option>
              <option value="ready_for_discharge">Ready for Discharge</option>
              <option value="discharged">Discharged</option>
            </select>

            <select
              value={patientWardFilter}
              onChange={(e) => setPatientWardFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            >
              <option value="">All Wards</option>
              {wards.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <th className="pb-3 font-medium">Patient / MRN</th>
                  <th className="pb-3 font-medium">Ward &amp; Bed</th>
                  <th className="pb-3 font-medium">Assigned Nurse</th>
                  <th className="pb-3 font-medium">Latest Temp</th>
                  <th className="pb-3 font-medium">Recovery</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPatients.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-8 text-center text-sm text-slate-500"
                    >
                      {loading
                        ? 'Loading patients...'
                        : 'No matching patients found. Register a patient to begin.'}
                    </td>
                  </tr>
                ) : (
                  filteredPatients.map((patient) => (
                    <tr key={patient.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3">
                        <Link
                          to={`/patients/${patient.id}`}
                          className="font-medium text-navy-900 hover:text-teal-700 hover:underline"
                        >
                          {patient.full_name}
                        </Link>
                        <p className="text-xs text-slate-500">{patient.mrn}</p>
                      </td>
                      <td className="py-3 pr-3">
                        {patient.bed_number ? (
                          <div>
                            <span className="font-medium text-slate-900">
                              {patient.bed_number}
                            </span>
                            <p className="text-xs text-slate-500">{patient.ward}</p>
                          </div>
                        ) : (
                          <span className="text-xs text-amber-700">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-600">
                        {patient.assigned_nurse_name || 'Unassigned'}
                      </td>
                      <td className="py-3 pr-3">
                        {patient.latest_temperature != null ? (
                          <Badge
                            variant={patient.latest_is_fever ? 'rose' : 'teal'}
                          >
                            {Number(patient.latest_temperature).toFixed(1)}°C
                          </Badge>
                        ) : (
                          <span className="text-xs text-slate-400">No readings</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-xs font-medium text-slate-700">
                        {patient.recovery.progress_days} /{' '}
                        {patient.recovery.required_days} days
                      </td>
                      <td className="py-3 pr-3">
                        <PatientStatusBadge status={patient.status} />
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {patient.status !== 'discharged' && (
                            <Button
                              variant="secondary"
                              className="px-2.5 py-1 text-xs"
                              onClick={() => {
                                setAssigningPatient(patient);
                                setSelectedBedId('');
                              }}
                            >
                              {patient.bed_number ? 'Change Bed' : 'Assign Bed'}
                            </Button>
                          )}
                          <Link
                            to={`/patients/${patient.id}`}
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

      <Card>
        <CardHeader
          title={`All Hospital Beds (${filteredBeds.length} of ${summary?.total ?? 0})`}
          subtitle="Live 74-bed inventory across hospital wards"
        />
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'all', label: `All (${summary?.total ?? 0})` },
                { key: 'occupied', label: `Occupied (${summary?.occupied ?? 0})` },
                { key: 'available', label: `Available (${summary?.available ?? 0})` },
                {
                  key: 'discharged',
                  label: `Discharged (${summary?.discharged ?? 0})`,
                },
                {
                  key: 'maintenance',
                  label: `Maintenance (${summary?.maintenance ?? 0})`,
                },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setBedStatusFilter(tab.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    bedStatusFilter === tab.key
                      ? 'bg-navy-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={bedWardFilter}
              onChange={(e) => setBedWardFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Wards</option>
              {wards.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {filteredBeds.map((bed) => (
              <div
                key={bed.id}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-semibold text-slate-900">
                      {bed.bed_number}
                    </span>
                    <BedStatusBadge status={bed.status} />
                  </div>
                  <p className="mt-1 truncate text-[11px] text-slate-500">
                    {bed.ward}
                  </p>
                </div>

                <div className="mt-2.5 border-t border-slate-100 pt-2">
                  {bed.patient ? (
                    <Link
                      to={`/patients/${bed.patient.id}`}
                      className="block truncate text-xs font-medium text-teal-700 hover:underline"
                    >
                      {bed.patient.full_name}
                    </Link>
                  ) : bed.status === 'discharged' ||
                    bed.status === 'maintenance' ? (
                    <button
                      type="button"
                      onClick={() => handleBedTurnover(bed.id, 'available')}
                      className="text-xs font-medium text-navy-900 hover:text-teal-700"
                    >
                      Mark Available
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">Ready</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
