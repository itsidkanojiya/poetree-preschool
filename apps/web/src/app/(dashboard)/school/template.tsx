import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { officeModuleForPage } from '@poetree/shared';
import { getCurrentUser } from '@/lib/api';

/**
 * The school office's pages, for a teacher: only those of a module the School
 * Admin switched on for them. A template rather than a layout, so the check
 * runs on every navigation, not only the first page opened. The API refuses
 * the rest anyway; this sends them home instead of to an error.
 */
export default async function SchoolTemplate({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (user.role === 'TEACHER') {
    // Set by the middleware for every page it lets through.
    const pathname = (await headers()).get('x-pathname') ?? '';
    const module = officeModuleForPage(pathname);
    if (!module || !(user.officeModules ?? []).includes(module)) redirect('/teacher');
  }
  return children;
}
