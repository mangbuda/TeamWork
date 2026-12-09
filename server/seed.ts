import { db } from './db.js';

function makeAvatarSvg(initials: string, bg1: string, bg2: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="60" fill="url(#g)"/>
    <circle cx="60" cy="44" r="20" fill="rgba(255,255,255,0.25)"/>
    <path d="M24 108c4-22 20-32 36-32s32 10 36 32" fill="rgba(255,255,255,0.22)"/>
    <text x="60" y="70" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="38" font-weight="700" fill="#ffffff">${initials}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function seedIfEmpty(): void {
  const memberCount = (db.prepare('SELECT COUNT(*) as c FROM members').get() as { c: number }).c;
  if (memberCount > 0) return;

  const now = new Date().toISOString();

  const insertMember = db.prepare(`
    INSERT INTO members (name, role, avatar_url, color, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const komangId = Number(
    insertMember.run(
      'Komang Buda Artha',
      'Data Migration Lead',
      makeAvatarSvg('KB', '#2563EB', '#1D4ED8'),
      '#2563EB',
      1,
      now
    ).lastInsertRowid
  );

  const berniceId = Number(
    insertMember.run(
      'Bernice Abigail',
      'Data Migration Consultant',
      makeAvatarSvg('BA', '#7C3AED', '#6D28D9'),
      '#7C3AED',
      1,
      now
    ).lastInsertRowid
  );

  const tegarId = Number(
    insertMember.run(
      'Mochamad Bintang Tegar',
      'Data Migration Consultant',
      makeAvatarSvg('MT', '#059669', '#047857'),
      '#059669',
      1,
      now
    ).lastInsertRowid
  );

  const insertClient = db.prepare(`
    INSERT INTO clients (name, code, color, description, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  const clientsData: Array<[string, string, string, string]> = [
    ['CNAF', 'CNAF', '#2563EB', 'CIMB Niaga Auto Finance — Data Migration & Support'],
    ['SMS Finance', 'SMSF', '#7C3AED', 'SMS Finance — Rehearsal & Go-Live Support'],
    ['BFI', 'BFI', '#059669', 'BFI Finance — Plan Migration Tahap 3 PBF'],
    ['FMF', 'FMF', '#D97706', 'FMF — Migration & Airflow Testing'],
    ['Smart Finance', 'SMFR3', '#DC2626', 'Smart Finance — Monitoring & Rehearsal Defect'],
    ['ORIX', 'ORIX', '#0891B2', 'ORIX Indonesia Finance — Data Migration'],
    ['Mitsui', 'MITSUI', '#4F46E5', 'Mitsui Leasing — Data Migration'],
    ['CSUL', 'CSUL', '#DB2777', 'CSUL Finance — Data Migration'],
    ['Internal', 'INT', '#475569', 'Internal Team, Documentation & Meeting'],
  ];

  const clientIds: Record<string, number> = {};
  for (const [name, code, color, desc] of clientsData) {
    clientIds[name] = Number(insertClient.run(name, code, color, desc, now).lastInsertRowid);
  }

  const insertTask = db.prepare(`
    INSERT INTO tasks (member_id, client_id, title, description, status, priority, start_date, end_date, has_target_range, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  type SeedTask = {
    memberId: number;
    client: string;
    title: string;
    description: string;
    status: 'Todo' | 'In Progress' | 'Done' | 'Blocked';
    priority: 'Low' | 'Medium' | 'High';
    start: string;
    end: string;
    range: number;
  };

  // Curated representative tasks from DA KOMANG.xlsx, DA - BERNICE - JULY TO DEC.csv, and TARIKAN JIRA TEGAR 1.csv
  const tasks: SeedTask[] = [
    // Komang (Jan - Dec 2026)
    { memberId: komangId, client: 'Internal', title: 'Meeting hasil CI (internal)', description: 'Review hasil Continuous Integration internal tim migrasi.', status: 'Done', priority: 'Medium', start: '2026-01-07', end: '2026-01-07', range: 0 },
    { memberId: komangId, client: 'SMS Finance', title: 'Weekly SMSF & Migration 1', description: 'Weekly sync SMS Finance dan koordinasi Migration 1.', status: 'Done', priority: 'Medium', start: '2026-01-12', end: '2026-01-12', range: 0 },
    { memberId: komangId, client: 'BFI', title: 'Plan Migration Tahap 3 PBF - Surrounding Squad', description: 'Perencanaan migrasi tahap 3 PBF bersama squad terkait.', status: 'Done', priority: 'High', start: '2026-01-15', end: '2026-01-16', range: 1 },
    { memberId: komangId, client: 'Internal', title: 'Meeting data master, CI, dan rekon', description: 'Sinkronisasi format data master dan rekonsiliasi.', status: 'Done', priority: 'Medium', start: '2026-01-20', end: '2026-01-20', range: 0 },
    { memberId: komangId, client: 'ORIX', title: 'Review mapping data migrasi ORIX', description: 'Pengecekan tabel mapping dan validasi data awal ORIX.', status: 'Done', priority: 'Medium', start: '2026-02-10', end: '2026-02-12', range: 1 },
    { memberId: komangId, client: 'Mitsui', title: 'Validasi skrip migrasi kontrak Mitsui', description: 'Uji coba skrip migrasi dan pengecekan balance.', status: 'Done', priority: 'High', start: '2026-03-09', end: '2026-03-11', range: 1 },
    { memberId: komangId, client: 'CSUL', title: 'Rehearsal migrasi data CSUL', description: 'Eksekusi rehearsal dan rekonsiliasi saldo.', status: 'Done', priority: 'High', start: '2026-04-14', end: '2026-04-16', range: 1 },
    { memberId: komangId, client: 'CNAF', title: 'Support Go-Live CNAF & Validasi Rekon', description: 'Pendampingan go-live dan validasi data pasca migrasi.', status: 'Done', priority: 'High', start: '2026-05-18', end: '2026-05-21', range: 1 },
    { memberId: komangId, client: 'BFI', title: 'Meeting rollback data migrasi BFI & Dokumen Manual', description: 'Pembahasan prosedur rollback BFI dan update dokumen manual migrasi.', status: 'Done', priority: 'High', start: '2026-11-16', end: '2026-11-19', range: 1 },
    { memberId: komangId, client: 'CNAF', title: 'Test data migrasi & Cek issue LC CNAF', description: 'Pengujian data migrasi dan investigasi issue LC CNAF.', status: 'Done', priority: 'Medium', start: '2026-11-23', end: '2026-11-23', range: 0 },
    { memberId: komangId, client: 'FMF', title: 'Testing Airflow migrasi FMF & Smart Finance', description: 'Uji coba pipeline Airflow untuk job migrasi otomatis.', status: 'Done', priority: 'Medium', start: '2026-11-26', end: '2026-11-27', range: 1 },
    { memberId: komangId, client: 'FMF', title: 'Follow-up status pekerjaan FMF & Investigasi data', description: 'Follow-up konfirmasi status FMF serta pengecekan issue.', status: 'Done', priority: 'Medium', start: '2026-12-03', end: '2026-12-03', range: 0 },
    { memberId: komangId, client: 'CNAF', title: 'Review & buat script query migrasi CNAF', description: 'Optimasi query migrasi dan pengecekan hasil tarikan data CNAF.', status: 'Done', priority: 'High', start: '2026-12-04', end: '2026-12-04', range: 0 },
    { memberId: komangId, client: 'CNAF', title: 'Finalisasi rekonsiliasi saldo & laporan migrasi CNAF', description: 'Pengecekan akhir saldo migrasi CNAF dan penyusunan summary report.', status: 'In Progress', priority: 'High', start: '2026-12-07', end: '2026-12-10', range: 1 },
    { memberId: komangId, client: 'Internal', title: 'Weekly sync tim migrasi & review backlog Desember', description: 'Koordinasi pembagian task akhir tahun bersama Bernice dan Tegar.', status: 'In Progress', priority: 'Medium', start: '2026-12-09', end: '2026-12-09', range: 0 },
    { memberId: komangId, client: 'FMF', title: 'Deploy & monitoring pipeline Airflow FMF', description: 'Monitoring eksekusi batch migrasi FMF di environment QA/Prod.', status: 'Todo', priority: 'High', start: '2026-12-14', end: '2026-12-16', range: 1 },

    // Bernice (Jul - Dec 2026)
    { memberId: berniceId, client: 'CNAF', title: 'Perbaikan data & solving tiket rehearsal 3 CNAF', description: 'ACT-8793: Perbaikan data dan solving tiket untuk rehearsal 3 CNAF.', status: 'Done', priority: 'High', start: '2026-07-01', end: '2026-07-03', range: 1 },
    { memberId: berniceId, client: 'SMS Finance', title: 'Solving ticket CNAF dan SMSF + script datamart MIS', description: 'ACT-8797: Bantu perbaikan script datamart tim MIS CNAF dan solving tiket SMSF.', status: 'Done', priority: 'Medium', start: '2026-07-06', end: '2026-07-10', range: 1 },
    { memberId: berniceId, client: 'CNAF', title: 'Support After Go-Live CNAF dan SMSF', description: 'ACT-8809: Monitoring & support pasca go-live CNAF dan SMSF.', status: 'Done', priority: 'High', start: '2026-07-20', end: '2026-07-23', range: 1 },
    { memberId: berniceId, client: 'CNAF', title: 'Validasi data angsuran & kontrak CNAF', description: 'Pengecekan konsistensi data kontrak pasca migrasi.', status: 'Done', priority: 'Medium', start: '2026-08-10', end: '2026-08-12', range: 1 },
    { memberId: berniceId, client: 'SMS Finance', title: 'Rekonsiliasi data reporting SMSF', description: 'Sinkronisasi data reporting bulanan SMS Finance.', status: 'Done', priority: 'Medium', start: '2026-09-14', end: '2026-09-16', range: 1 },
    { memberId: berniceId, client: 'CNAF', title: 'Fixing script migrasi & patch data CNAF', description: 'Perbaikan skrip transformasi untuk batch tambahan.', status: 'Done', priority: 'High', start: '2026-10-12', end: '2026-10-14', range: 1 },
    { memberId: berniceId, client: 'SMS Finance', title: 'Support tiket & verifikasi data SMSF November', description: 'Penyelesaian tiket dukungan operasional SMSF.', status: 'Done', priority: 'Medium', start: '2026-11-09', end: '2026-11-11', range: 1 },
    { memberId: berniceId, client: 'CNAF', title: 'Support After Go-Live CNAF & Pengecekan Datamart', description: 'Pengecekan harian datamart CNAF dan penyelesaian tiket user.', status: 'In Progress', priority: 'High', start: '2026-12-08', end: '2026-12-11', range: 1 },
    { memberId: berniceId, client: 'SMS Finance', title: 'Cek tiket discrepancy data SMSF', description: 'Investigasi perbedaan nominal pada laporan cabang SMSF.', status: 'In Progress', priority: 'Medium', start: '2026-12-09', end: '2026-12-09', range: 0 },
    { memberId: berniceId, client: 'CNAF', title: 'Dokumentasi closing tiket & handover CNAF', description: 'Merapikan log penyelesaian tiket untuk laporan akhir bulan.', status: 'Todo', priority: 'Low', start: '2026-12-17', end: '2026-12-18', range: 1 },

    // Tegar (Jun - Dec 2026)
    { memberId: tegarId, client: 'Smart Finance', title: 'SMFR3-5681: Penggabungan CG Balikpapan R4', description: 'Rehearsal Defect: CG Balikpapan R4 digabung menjadi 1 CG Balikpapan.', status: 'Done', priority: 'Medium', start: '2026-06-02', end: '2026-06-02', range: 0 },
    { memberId: tegarId, client: 'Smart Finance', title: 'SMFR3-5722: Perbaikan WO Date kontrak belum WO', description: 'Rehearsal Defect: Kontrak belum WO sudah muncul WO Date-nya.', status: 'Done', priority: 'High', start: '2026-06-09', end: '2026-06-09', range: 0 },
    { memberId: tegarId, client: 'Smart Finance', title: 'SMFR3-6555: Sinkronisasi AMS & FMS AP Insurance', description: 'Monitoring Defect: Kontrak change insco pada menu AMS disinkronkan ke FMS.', status: 'Done', priority: 'High', start: '2026-09-10', end: '2026-09-11', range: 1 },
    { memberId: tegarId, client: 'Smart Finance', title: 'SMFR3-6626: Kontrak Migrasi ICP RRD', description: 'Monitoring Defect: Penyesuaian status kontrak migrasi ICP.', status: 'Done', priority: 'High', start: '2026-09-15', end: '2026-09-15', range: 0 },
    { memberId: tegarId, client: 'Smart Finance', title: 'SMFR3-6848: Proses Cancel With Return List PDC Kosong', description: 'Monitoring Defect: Perbaikan data list PDC saat cancel with return.', status: 'Done', priority: 'High', start: '2026-09-26', end: '2026-09-28', range: 1 },
    { memberId: tegarId, client: 'Smart Finance', title: 'SMFR3-7068: TMS Jadwal Angsuran Double Tiap Bulan', description: 'Monitoring Defect: Perbaikan jadwal angsuran ganda di modul TMS.', status: 'Done', priority: 'High', start: '2026-10-08', end: '2026-10-08', range: 0 },
    { memberId: tegarId, client: 'Smart Finance', title: 'SMFR3-7187: NA Reversal no data 04402123001170', description: 'Monitoring Defect: Perbaikan data NA Reversal.', status: 'Done', priority: 'High', start: '2026-10-23', end: '2026-10-23', range: 0 },
    { memberId: tegarId, client: 'Smart Finance', title: 'SMFR3-7261: Perbaikan Product ID & Approval History', description: 'Monitoring Defect: Penyelesaian tiket SMFR3-7261 dan SMFR3-6437.', status: 'Done', priority: 'High', start: '2026-10-29', end: '2026-10-29', range: 0 },
    { memberId: tegarId, client: 'Smart Finance', title: 'Monitoring pasca deploy & regression check SMFR3', description: 'Pengecekan stabilitas data migrasi Smart Finance.', status: 'Done', priority: 'Medium', start: '2026-11-12', end: '2026-11-14', range: 1 },
    { memberId: tegarId, client: 'Smart Finance', title: 'Investigasi & patching defect saldo cabang SMFR3', description: 'Pengecekan saldo bank account & head cashier balance.', status: 'In Progress', priority: 'High', start: '2026-12-08', end: '2026-12-10', range: 1 },
    { memberId: tegarId, client: 'BFI', title: 'Bantu validasi data staging BFI PBF Tahap 3', description: 'Cross-check hasil ekstraksi data staging BFI.', status: 'In Progress', priority: 'Medium', start: '2026-12-09', end: '2026-12-09', range: 0 },
    { memberId: tegarId, client: 'Smart Finance', title: 'Audit data closing akhir tahun SMFR3', description: 'Persiapan validasi data sebelum tutup buku Desember.', status: 'Todo', priority: 'Medium', start: '2026-12-21', end: '2026-12-23', range: 1 },
  ];

  const tx = db.prepare('BEGIN');
  const commit = db.prepare('COMMIT');
  tx.run();
  try {
    for (const t of tasks) {
      insertTask.run(
        t.memberId,
        clientIds[t.client] ?? null,
        t.title,
        t.description,
        t.status,
        t.priority,
        t.start,
        t.end,
        t.range,
        now,
        now
      );
    }
    commit.run();
  } catch (err) {
    db.prepare('ROLLBACK').run();
    throw err;
  }
}
