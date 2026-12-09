import { Badge } from '../ui/Badge';

const PATIENT_STATUS_MAP = {
  admitted: { label: 'Admitted', variant: 'navy' },
  under_review: { label: 'Eligible for Review', variant: 'teal' },
  ready_for_discharge: { label: 'Ready for Discharge', variant: 'teal' },
  discharged: { label: 'Discharged', variant: 'neutral' },
};

const BED_STATUS_MAP = {
  available: { label: 'Available', variant: 'teal' },
  occupied: { label: 'Occupied', variant: 'navy' },
  discharged: { label: 'Discharged', variant: 'amber' },
  maintenance: { label: 'Maintenance', variant: 'rose' },
  reserved: { label: 'Reserved', variant: 'neutral' },
};

export function PatientStatusBadge({ status }) {
  const cfg = PATIENT_STATUS_MAP[status] || {
    label: status || 'Unknown',
    variant: 'neutral',
  };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function BedStatusBadge({ status }) {
  const cfg = BED_STATUS_MAP[status] || {
    label: status || 'Unknown',
    variant: 'neutral',
  };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

