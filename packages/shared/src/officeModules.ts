import { z } from 'zod';

/**
 * The school office's modules a teacher can be given, one switch each.
 *
 * A teacher works their own classes with the rights of a teacher. A switch
 * gives them the office's rights in one module, for the whole school, in the
 * portal: an office worker who also teaches, a teacher who keeps the fees.
 *
 * Never on a switch, whatever is switched on: the Teachers module (and with it
 * these switches), Settings, the plan, deleting anything, and setting someone
 * else's password. Those stay with the School Admin.
 */
export const OFFICE_MODULES = [
  'overview',
  'students',
  'leads',
  'registrations',
  'fees',
  'classrooms',
  'id_cards',
  'homework',
  'results',
  'certificates',
  'notices',
  'gallery',
  'reports',
  'staff',
  'staff_leave',
] as const;

export type OfficeModule = (typeof OFFICE_MODULES)[number];

export const OFFICE_MODULE_INFO: Record<
  OfficeModule,
  { label: string; description: string; pages: string[] }
> = {
  overview: {
    label: 'Overview',
    description: 'The school dashboard: figures, fees collected, birthdays.',
    pages: ['/school'],
  },
  students: {
    label: 'Students & parents',
    description: 'Add and edit children and their families, documents and photos.',
    pages: ['/school/students', '/school/parents'],
  },
  leads: {
    label: 'Enquiries',
    description: 'Families who left a number at the gate, and ringing them back.',
    pages: ['/school/leads'],
  },
  registrations: {
    label: 'Registrations',
    description: 'Families asking for a place: approve or refuse them.',
    pages: ['/school/registrations'],
  },
  fees: {
    label: 'Fees',
    description: 'Fee structure, invoices, payments and payments to approve.',
    pages: ['/school/fees'],
  },
  classrooms: {
    label: 'Classrooms & timetable',
    description: 'Classes, academic years, subjects and the timetable.',
    pages: ['/school/classrooms', '/school/timetable'],
  },
  id_cards: {
    label: 'ID cards',
    description: 'Issue, print and replace children’s ID cards.',
    pages: ['/school/id-cards'],
  },
  homework: {
    label: 'Homework & class stream',
    description: 'Homework and class posts for every class, not only their own.',
    pages: ['/school/homework', '/school/stream'],
  },
  results: {
    label: 'Results & progress',
    description: 'Report cards for every class, and children’s progress.',
    pages: ['/school/results', '/school/progress'],
  },
  certificates: {
    label: 'Certificates',
    description: 'Certificates the school awards.',
    pages: ['/school/certificates'],
  },
  notices: {
    label: 'Announcements & messages',
    description: 'Announcements to the school, and messages to any family.',
    pages: ['/school/notices', '/school/messages', '/school/conversations'],
  },
  gallery: {
    label: 'Gallery',
    description: 'Events, photos and videos.',
    pages: ['/school/gallery'],
  },
  reports: {
    label: 'Reports',
    description: 'Reports and exports.',
    // The Excel exports' download, which the Students page offers too.
    pages: ['/school/reports', '/school/exports'],
  },
  staff: {
    label: 'Staff records & attendance',
    description: 'Staff details, who is in today, and the check-in rules. For HR.',
    pages: ['/school/staff'],
  },
  staff_leave: {
    label: 'Staff leave',
    description: 'Say yes or no to leave and attendance corrections. For the principal.',
    pages: ['/school/staff-leave'],
  },
};

export const setOfficeModulesSchema = z.object({
  modules: z.array(z.enum(OFFICE_MODULES)).max(OFFICE_MODULES.length),
});
export type SetOfficeModulesInput = z.infer<typeof setOfficeModulesSchema>;

/** Keeps the known modules of a stored list, in the order above. */
export function readOfficeModules(value: unknown): OfficeModule[] {
  if (!Array.isArray(value)) return [];
  return OFFICE_MODULES.filter((module) => value.includes(module));
}

/** The module a portal page belongs to; null for a page no switch opens. */
export function officeModuleForPage(pathname: string): OfficeModule | null {
  for (const module of OFFICE_MODULES) {
    for (const page of OFFICE_MODULE_INFO[module].pages) {
      const exact = page === '/school';
      if (exact ? pathname === page : pathname === page || pathname.startsWith(`${page}/`)) {
        return module;
      }
    }
  }
  return null;
}

/** Lists every module reads: the classes, years and subjects pages are built on. */
const EVERY_MODULE: readonly OfficeModule[] = OFFICE_MODULES;

/** Modules whose pages show children by name. */
const READ_CHILDREN: readonly OfficeModule[] = [
  'students',
  'registrations',
  'fees',
  'id_cards',
  'results',
  'certificates',
  'notices',
];

/**
 * API paths, most specific first. `module` opens the path for reading and
 * writing; `readBy` opens it for reading only, to modules whose pages need it.
 */
const API_RULES: Array<{
  pattern: RegExp;
  module: OfficeModule;
  readBy?: readonly OfficeModule[];
}> = [
  { pattern: /^\/students\/[^/]+\/id-cards?$/, module: 'id_cards' },
  { pattern: /^\/classrooms\/[^/]+\/id-cards$/, module: 'id_cards' },
  { pattern: /^\/id-cards(\/|$)/, module: 'id_cards' },
  { pattern: /^\/(students|parents|enrolments)(\/|$)/, module: 'students', readBy: READ_CHILDREN },
  { pattern: /^\/registrations(\/|$)/, module: 'registrations' },
  { pattern: /^\/fees(\/|$)/, module: 'fees' },
  {
    pattern: /^\/(classrooms|academic-years|class-levels|subjects)(\/|$)/,
    module: 'classrooms',
    readBy: EVERY_MODULE,
  },
  { pattern: /^\/timetable(\/|$)/, module: 'classrooms' },
  { pattern: /^\/(homework|classroom-posts)(\/|$)/, module: 'homework' },
  { pattern: /^\/(results|progress)(\/|$)/, module: 'results' },
  { pattern: /^\/certificates(\/|$)/, module: 'certificates' },
  { pattern: /^\/(notices|family-messages)(\/|$)/, module: 'notices' },
  { pattern: /^\/gallery(\/|$)/, module: 'gallery' },
  { pattern: /^\/reports(\/|$)/, module: 'reports' },
  // The Students page exports its list too.
  { pattern: /^\/exports(\/|$)/, module: 'reports', readBy: ['students'] },
  { pattern: /^\/dashboard(\/|$)/, module: 'overview' },
  { pattern: /^\/staff\/(leave|corrections)(\/|$)/, module: 'staff_leave' },
  { pattern: /^\/staff(\/|$)/, module: 'staff' },
];

/** Setting someone's password, or making an account from someone else's. */
const ACCOUNT_TAKEOVER = /\/(reset-password|change-password|from-account)$/;

export type OfficeAccess =
  /** Any one of these modules opens the request. */
  | { kind: 'modules'; modules: readonly OfficeModule[]; module: OfficeModule }
  /** Holding any module at all opens it (a file a module's page shows). */
  | { kind: 'any' }
  /** In a module, but kept for the School Admin: a delete, a password. */
  | { kind: 'admin_only'; module: OfficeModule }
  /** No switch opens this. */
  | { kind: 'none' };

/**
 * What a teacher's switches can open for one API request.
 *
 * `path` is the path under `/api/v1`, without the query.
 */
export function officeAccessFor(method: string, path: string): OfficeAccess {
  const verb = method.toUpperCase();
  const reading = verb === 'GET' || verb === 'HEAD';

  // A photograph or document a module's page shows. Its id is only learnt
  // from a page the teacher may already open.
  if (reading && /^\/files\/[^/]+$/.test(path)) return { kind: 'any' };

  const rule = API_RULES.find((candidate) => candidate.pattern.test(path));
  if (!rule) return { kind: 'none' };

  if (verb === 'DELETE' || ACCOUNT_TAKEOVER.test(path)) {
    return { kind: 'admin_only', module: rule.module };
  }

  const modules = reading && rule.readBy ? [rule.module, ...rule.readBy] : [rule.module];
  return { kind: 'modules', modules: [...new Set(modules)], module: rule.module };
}
