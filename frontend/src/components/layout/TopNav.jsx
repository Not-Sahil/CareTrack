import { useCallback, useEffect, useState } from 'react';
import { Bell, LogOut, Menu, UserCircle } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { authApi } from '../../services/api';
import { ROLE_LABELS } from '../../utils/constants';

export function TopNav({ user, onMenuClick, onLogout }) {
  const roleLabel = ROLE_LABELS[user?.role] || 'Staff';
  const [notifications, setNotifications] = useState([]);
  const [openDropdown, setOpenDropdown] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const list = await authApi.listNotifications();
      setNotifications(Array.isArray(list) ? list : []);
    } catch {
      // Non-blocking in offline/local-demo mode
    }
  }, []);

  useEffect(() => {
    if (user?.id) {
      loadNotifications();
    }
  }, [user?.id, loadNotifications]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleMarkRead = async (id) => {
    try {
      await authApi.markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, is_read: true } : item))
      );
    } catch {
      // Ignore transient error
    }
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="hidden sm:block">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Hospital Patient Monitoring &amp; Discharge
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 sm:gap-4">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              const next = !openDropdown;
              setOpenDropdown(next);
              if (next) loadNotifications();
            }}
            className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {openDropdown && (
            <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Clinical Notifications
                </span>
                <button
                  type="button"
                  onClick={() => setOpenDropdown(false)}
                  className="text-xs text-slate-400 hover:text-slate-600"
                >
                  Close
                </button>
              </div>
              {notifications.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  No notifications yet.
                </p>
              ) : (
                <div className="max-h-64 space-y-2 overflow-y-auto">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`rounded-lg border p-2.5 text-xs ${
                        n.is_read
                          ? 'border-slate-100 bg-slate-50 text-slate-600'
                          : 'border-teal-200 bg-teal-50/50 text-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold">{n.title}</span>
                        {!n.is_read && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(n.id)}
                            className="shrink-0 text-[11px] font-medium text-teal-700 hover:underline"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="h-6 w-px bg-slate-200" />

        <div className="flex items-center gap-2.5">
          <UserCircle className="h-7 w-7 text-navy-900" />
          <div className="hidden text-left sm:block">
            <p className="text-sm font-medium leading-none text-slate-900">
              {user?.name || 'Clinical Staff'}
            </p>
            <p className="mt-1 text-xs leading-none text-slate-500">
              {user?.email || 'staff@caretrack.hospital'}
            </p>
          </div>
          <Badge variant="teal">{roleLabel}</Badge>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>
    </header>
  );
}
