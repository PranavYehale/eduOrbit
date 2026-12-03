'use client';
import { useQuery } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { Card } from '@/components/ui/card';
import { QueryView } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { Pagination, TableWrap } from '@/components/ui/table';
import { get } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import type { Page } from '@/lib/types';

interface L { id: string; actorName: string | null; actorEmail: string | null; action: string; entityType: string; entityId: string | null; before: unknown; after: unknown; ip: string | null; createdAt: string }
const TYPES = ['User', 'CourseOffering', 'Course', 'Assignment', 'Submission', 'Evaluation', 'Enrollment', 'AssessmentScheme', 'Semester', 'Certificate', 'Announcement', 'LearningMaterial'];

export default function AuditLogs() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [entityType, setType] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['audit', page, q, entityType], queryFn: () => get<Page<L>>('/audit-logs', { page, pageSize: 30, q, entityType }) });
  return (
    <>
      <PageHeader title="Audit log" description="An append-only record of security-relevant and academic changes. Entries cannot be edited or deleted." />
      <div className="mb-4 flex flex-wrap gap-3">
        <Input aria-label="Search actions" placeholder="Search action, e.g. marks.published" className="w-72" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <Select aria-label="Entity type" className="w-56" value={entityType} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">All record types</option>{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
      </div>
      <QueryView q={list}>
        {(d) => (
          <Card>
            <TableWrap caption="Audit entries">
              <table className="table-base">
                <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>IP</th></tr></thead>
                <tbody>
                  {d.items.map((l) => (
                    <Fragment key={l.id}>
                      <tr className="cursor-pointer" onClick={() => setOpen(open === l.id ? null : l.id)} aria-expanded={open === l.id}>
                        <td className="whitespace-nowrap text-muted">{fmtDateTime(l.createdAt)}</td>
                        <td>{l.actorName ?? 'System'}<span className="block text-xs text-muted">{l.actorEmail}</span></td>
                        <td className="font-mono text-xs">{l.action}</td>
                        <td className="text-xs">{l.entityType}<span className="block font-mono text-muted">{l.entityId?.slice(0, 8)}</span></td>
                        <td className="text-xs text-muted">{l.ip ?? '—'}</td>
                      </tr>
                      {open === l.id && (
                        <tr><td colSpan={5} className="bg-canvas"><div className="grid gap-3 md:grid-cols-2">{(['before', 'after'] as const).map((k) => <div key={k}><p className="mb-1 text-xs font-semibold capitalize text-muted">{k}</p><pre className="max-h-64 overflow-auto rounded-lg bg-white p-3 text-xs">{l[k] ? JSON.stringify(l[k], null, 2) : '—'}</pre></div>)}</div></td></tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />
          </Card>
        )}
      </QueryView>
    </>
  );
}
