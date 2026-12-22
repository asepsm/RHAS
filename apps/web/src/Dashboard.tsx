import { useState } from 'react';
import type { Role } from './api';
import { Approvals } from './Approvals';
import { Attendance } from './Attendance';
import { Leave } from './Leave';

export function Dashboard({ role }: { role: Role }) {
  const [leave, setLeave] = useState(false);

  if (role === 'SUPERADMIN') return <Approvals actor={role} />;
  if (leave) return <Leave onBack={() => setLeave(false)} />;
  return (
    <>
      <Attendance />
      <button className="btn alt" onClick={() => setLeave(true)}>
        Ajukan Izin/Cuti
      </button>
    </>
  );
}
