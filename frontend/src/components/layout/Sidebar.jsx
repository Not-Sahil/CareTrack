import { NavLink } from 'react-router-dom';
import {
  Activity,
  LayoutDashboard,
  ShieldCheck,
  Stethoscope,
  X,
} from 'lucide-react';
import { ROLES } from '../../utils/constants';

const NAV_ITEMS_BY_ROLE = {
  [ROLES.NURSE]: [
    { label: 'Nurse Station', to: '/nurse', icon: LayoutDashboard },
  ],
  [ROLES.DOCTOR]: [
    { label: 'Doctor Overview', to: '/doctor', icon: Stethoscope },
  ],
  [ROLES.ADMIN]: [
    { label: 'Admin Operations', to: '/admin', icon: ShieldCheck },
  ],
};

export function Sidebar({ role, isOpen, onClose }) {
  const navItems = NAV_ITEMS_BY_ROLE[role] || NAV_ITEMS_BY_ROLE[ROLES.NURSE];

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-navy-900 text-slate-100 transition-transform duration-200 lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <span className="text-base font-semibold tracking-tight text-white">
                CareTrack
              </span>
              <span className="block text-[11px] font-medium uppercase tracking-wider text-teal-400">
                Clinical Ops
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="rounded-lg bg-navy-950/60 px-3 py-2.5">
            <p className="text-xs font-medium text-slate-300">
              System Environment
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              CareTrack Platform v0.1.0
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
