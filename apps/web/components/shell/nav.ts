import { PERMISSIONS as P } from '@eduorbit/shared';
import {
  Award, BarChart3, FileQuestion, Bell, BookOpen, Building2, CalendarDays, ClipboardCheck, ClipboardList, FileClock, GraduationCap, Inbox, LayoutDashboard,
  Library, Megaphone, MessagesSquare, Scale, ShieldCheck, TrendingUp, Users,
} from 'lucide-react';
import type { Me } from '@/lib/types';

export interface NavItem { href: string; label: string; icon: React.ComponentType<{ className?: string }> }
export interface NavGroup { label: string; items: NavItem[] }

export function navFor(me: Me): NavGroup[] {
  const r = (k: string) => me.roles.includes(k);
  const p = (k: string) => me.permissions.includes(k);
  const groups: NavGroup[] = [];
  if (r('STUDENT'))
    groups.push({
      label: 'Learning',
      items: [
        { href: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { href: '/student/courses', label: 'My courses', icon: BookOpen },
        { href: '/catalog', label: 'Course catalog', icon: Library },
        { href: '/student/quizzes', label: 'Tests & quizzes', icon: FileQuestion },
        { href: '/student/progress', label: 'Progress', icon: TrendingUp },
        { href: '/student/results', label: 'Results', icon: GraduationCap },
        { href: '/student/certificates', label: 'Certificates', icon: Award },
      ],
    });
  if (r('FACULTY') || r('HOD'))
    groups.push({
      label: 'Teaching',
      items: [
        { href: '/faculty/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { href: '/faculty/courses', label: 'My courses', icon: BookOpen },
        { href: '/faculty/assignments', label: 'Assignments', icon: ClipboardList },
        { href: '/faculty/moderation', label: 'Moderation', icon: Scale },
      ],
    });
  if (r('EVALUATOR') || r('FACULTY'))
    groups.push({ label: 'Evaluation', items: [{ href: '/evaluator/dashboard', label: 'Assigned to me', icon: ClipboardCheck }] });
  if (p(P.REPORTS_INSTITUTION) || p(P.REPORTS_DEPARTMENT) || p(P.USERS_READ)) {
    const items: NavItem[] = [{ href: '/admin/dashboard', label: 'Overview', icon: BarChart3 }];
    if (p(P.USERS_READ)) items.push({ href: '/admin/users', label: 'Users', icon: Users });
    if (p(P.ACADEMIC_MANAGE)) items.push({ href: '/admin/academic', label: 'Academic structure', icon: Building2 });
    if (p(P.COURSES_READ_ALL) || p(P.COURSES_MANAGE_ALL)) items.push({ href: '/admin/courses', label: 'All courses', icon: Library });
    items.push({ href: '/admin/assessment-schemes', label: 'Assessment schemes', icon: Scale });
    if (p(P.AUDIT_READ)) items.push({ href: '/admin/audit-logs', label: 'Audit log', icon: FileClock });
    groups.push({ label: 'Administration', items });
  }
  groups.push({
    label: 'Campus',
    items: [
      { href: '/calendar', label: 'Calendar', icon: CalendarDays },
      { href: '/announcements', label: 'Announcements', icon: Megaphone },
      { href: '/discussions', label: 'Discussions', icon: MessagesSquare },
      { href: '/notifications', label: 'Notifications', icon: Bell },
    ],
  });
  return groups;
}
export const roleLabel = (me: Me) =>
  me.roles.includes('SUPER_ADMIN') ? 'Super administrator' : me.roles.includes('COLLEGE_ADMIN') ? 'College administrator' : me.roles.includes('HOD') ? 'HOD' : me.roles.includes('FACULTY') ? 'Faculty' : me.roles.includes('EVALUATOR') ? 'Evaluator' : 'Student';
export { Inbox, ShieldCheck };
