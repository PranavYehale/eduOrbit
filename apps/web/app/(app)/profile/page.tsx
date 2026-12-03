'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Camera, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ButtonLink, Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { QueryView } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page';
import { Avatar } from '@/components/ui/avatar';
import { ApiError, patch, uploadFile } from '@/lib/api';
import { hasRole, useMe } from '@/lib/hooks';

export default function Profile() {
  const me = useMe();
  const qc = useQueryClient();
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', rollNo: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (me.data) setF({ firstName: me.data.firstName, lastName: me.data.lastName, phone: me.data.phone ?? '', rollNo: me.data.rollNo ?? '' }); }, [me.data]);

  const onAvatarPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Profile photo must be less than 2 MB');
      return;
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
      toast.error('Please choose a PNG, JPG, or WebP image');
      return;
    }
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadFile(file, { purpose: 'AVATAR' });
      await patch('/auth/profile', {
        firstName: f.firstName,
        lastName: f.lastName,
        phone: f.phone || null,
        rollNo: f.rollNo || null,
        avatarFileId: uploaded.id,
      });
      toast.success('Profile photo updated');
      qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err: any) {
      toast.error(err.message || 'Failed to upload profile photo');
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const removeAvatar = async () => {
    setUploadingAvatar(true);
    try {
      await patch('/auth/profile', {
        firstName: f.firstName,
        lastName: f.lastName,
        phone: f.phone || null,
        rollNo: f.rollNo || null,
        avatarFileId: null,
      });
      toast.success('Profile photo removed');
      qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err: any) {
      toast.error(err.message || 'Failed to remove profile photo');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      await patch('/auth/profile', { firstName: f.firstName, lastName: f.lastName, phone: f.phone || null, rollNo: f.rollNo || null });
      toast.success('Profile saved');
      qc.invalidateQueries({ queryKey: ['me'] });
    } catch (e) { setErrors((e as ApiError).fieldErrors ?? {}); toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <QueryView q={me}>
      {(m) => {
        const student = hasRole(m, 'STUDENT');
        const rollLocked = student && !!m.rollNo;
        return (
          <>
            <PageHeader title="My profile" actions={<ButtonLink href="/profile/security" variant="secondary">Password & sessions</ButtonLink>} />
            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Personal details" />
                <CardBody className="grid gap-4 sm:grid-cols-2">
                  <Field label="First name" htmlFor="p-fn" error={errors.firstName}><Input id="p-fn" value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
                  <Field label="Last name" htmlFor="p-ln" error={errors.lastName}><Input id="p-ln" value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
                  <Field label="Mobile number" htmlFor="p-ph" error={errors.phone} hint="Visible only to you and college administrators."><Input id="p-ph" type="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
                  <Field label="Email" htmlFor="p-em" hint="Your login and the address we email. Contact the college office to change it."><Input id="p-em" value={m.email} disabled /></Field>
                  {student && <Field label="Roll number" htmlFor="p-roll" hint={rollLocked ? 'Assigned by your college.' : 'Enter the roll number your college gave you.'}><Input id="p-roll" value={f.rollNo} disabled={rollLocked} onChange={(e) => setF({ ...f, rollNo: e.target.value })} /></Field>}
                  <div className="flex items-end sm:col-span-2"><Button onClick={save} loading={busy}>Save changes</Button></div>
                </CardBody>
              </Card>
              <Card>
                <CardBody className="flex flex-col items-center text-center">
                  <div className="relative group">
                    <Avatar
                      fileId={m.avatarFileId}
                      name={`${m.firstName} ${m.lastName}`}
                      size="xl"
                      className="ring-4 ring-brand-50"
                    />
                    <label
                      htmlFor="avatar-upload"
                      className="absolute bottom-0 right-0 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-brand-600 text-white shadow-md hover:bg-brand-500 transition-colors"
                      title="Upload new profile picture"
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden />
                      <input
                        ref={avatarInputRef}
                        id="avatar-upload"
                        type="file"
                        accept="image/png, image/jpeg, image/webp"
                        className="sr-only"
                        onChange={onAvatarPicked}
                        disabled={uploadingAvatar}
                      />
                    </label>
                  </div>
                  <p className="mt-3 font-semibold text-ink">{m.firstName} {m.lastName}</p>
                  <p className="text-sm text-muted">{m.roles.map((r) => r.replace('_', ' ').toLowerCase()).join(', ')}</p>

                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={uploadingAvatar}
                      onClick={() => avatarInputRef.current?.click()}
                      className="text-xs h-7"
                    >
                      <Upload className="h-3 w-3" aria-hidden />
                      {m.avatarFileId ? 'Change photo' : 'Upload photo'}
                    </Button>
                    {m.avatarFileId && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={uploadingAvatar}
                        onClick={removeAvatar}
                        className="text-xs h-7 text-bad-600 hover:bg-bad-50 hover:text-bad-700"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden />
                        Remove
                      </Button>
                    )}
                  </div>
                  <p className="mt-2 text-[11px] text-muted">PNG, JPG or WebP up to 2 MB</p>
                </CardBody>
                <CardBody className="border-t border-line">
                  <h3 className="mb-2 text-sm font-semibold">Academic record</h3>
                  <p className="mb-3 text-xs text-muted">Maintained by your college. Ask the office if something is wrong.</p>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                    {m.registrationNo && <><dt className="text-muted">Registration no.</dt><dd>{m.registrationNo}</dd></>}
                    {m.employeeId && <><dt className="text-muted">Employee ID</dt><dd>{m.employeeId}</dd></>}
                    {m.department && <><dt className="text-muted">Department</dt><dd>{m.department.name}</dd></>}
                    {m.program && <><dt className="text-muted">Program</dt><dd>{m.program.name}</dd></>}
                    {m.currentSemesterNo && <><dt className="text-muted">Semester</dt><dd>{m.currentSemesterNo}</dd></>}
                    {m.division && <><dt className="text-muted">Division</dt><dd>{m.division.name}{m.batch ? ` · Batch ${m.batch.name}` : ''}</dd></>}
                  </dl>
                </CardBody>
              </Card>
            </div>
          </>
        );
      }}
    </QueryView>
  );
}
