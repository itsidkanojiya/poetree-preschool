import { describe, expect, it } from 'vitest';
import { officeAccessFor, officeModuleForPage, readOfficeModules } from '@poetree/shared';

/** Which switch opens which request — the map the API enforces. */
describe('office modules', () => {
  it('opens a module’s own paths for reading and writing', () => {
    expect(officeAccessFor('POST', '/fees/payments')).toMatchObject({
      kind: 'modules',
      modules: ['fees'],
    });
    expect(officeAccessFor('PATCH', '/students/abc')).toMatchObject({
      kind: 'modules',
      modules: ['students'],
    });
    expect(officeAccessFor('GET', '/gallery/events')).toMatchObject({
      kind: 'modules',
      modules: ['gallery'],
    });
  });

  it('lets other modules read the lists their pages are built on, never write them', () => {
    const read = officeAccessFor('GET', '/classrooms');
    expect(read.kind).toBe('modules');
    if (read.kind === 'modules') expect(read.modules).toContain('gallery');

    const children = officeAccessFor('GET', '/students');
    if (children.kind === 'modules') {
      expect(children.modules).toContain('fees');
      expect(children.modules).not.toContain('gallery');
    }

    expect(officeAccessFor('POST', '/classrooms')).toMatchObject({ modules: ['classrooms'] });
    expect(officeAccessFor('PATCH', '/students/abc')).toMatchObject({ modules: ['students'] });
  });

  it('lets the Students page export its list, and only read it', () => {
    expect(officeAccessFor('GET', '/exports')).toMatchObject({ modules: ['reports', 'students'] });
    expect(officeModuleForPage('/school/exports')).toBe('reports');
  });

  it('gives a child’s ID card to ID cards, not to Students', () => {
    expect(officeAccessFor('GET', '/students/abc/id-card')).toMatchObject({ module: 'id_cards' });
    expect(officeAccessFor('GET', '/students/abc/id-cards')).toMatchObject({ module: 'id_cards' });
    expect(officeAccessFor('GET', '/classrooms/abc/id-cards')).toMatchObject({
      module: 'id_cards',
    });
  });

  it('keeps deletes and other people’s passwords for the School Admin', () => {
    expect(officeAccessFor('DELETE', '/students/abc/permanently')).toEqual({
      kind: 'admin_only',
      module: 'students',
    });
    expect(officeAccessFor('DELETE', '/gallery/photos/abc')).toEqual({
      kind: 'admin_only',
      module: 'gallery',
    });
    expect(officeAccessFor('POST', '/parents/abc/reset-password').kind).toBe('admin_only');
    expect(officeAccessFor('POST', '/parents/abc/from-account').kind).toBe('admin_only');
  });

  it('never opens the teachers, settings or the plan', () => {
    expect(officeAccessFor('GET', '/teachers')).toEqual({ kind: 'none' });
    expect(officeAccessFor('PUT', '/teachers/abc/office-modules')).toEqual({ kind: 'none' });
    expect(officeAccessFor('PATCH', '/school/profile')).toEqual({ kind: 'none' });
    expect(officeAccessFor('GET', '/publication/schools')).toEqual({ kind: 'none' });
    expect(officeAccessFor('GET', '/me/classrooms')).toEqual({ kind: 'none' });
  });

  it('keeps staff records and staff leave on switches of their own', () => {
    expect(officeAccessFor('PUT', '/staff/records/abc')).toMatchObject({ modules: ['staff'] });
    expect(officeAccessFor('GET', '/staff/leave-types')).toMatchObject({ modules: ['staff'] });
    expect(officeAccessFor('GET', '/staff/leave')).toMatchObject({ modules: ['staff_leave'] });
    expect(officeAccessFor('POST', '/staff/corrections/abc/decide')).toMatchObject({
      modules: ['staff_leave'],
    });
    expect(officeAccessFor('POST', '/my-work/punch')).toEqual({ kind: 'none' });
    expect(officeModuleForPage('/school/staff/records/abc')).toBe('staff');
    expect(officeModuleForPage('/school/staff-leave')).toBe('staff_leave');
  });

  it('lets any module read a file its page shows, never upload or delete one', () => {
    expect(officeAccessFor('GET', '/files/abc')).toEqual({ kind: 'any' });
    expect(officeAccessFor('POST', '/files')).toEqual({ kind: 'none' });
  });

  it('names the module of a portal page', () => {
    expect(officeModuleForPage('/school')).toBe('overview');
    expect(officeModuleForPage('/school/fees/structure')).toBe('fees');
    expect(officeModuleForPage('/school/messages')).toBe('notices');
    expect(officeModuleForPage('/school/teachers')).toBeNull();
    expect(officeModuleForPage('/school/settings')).toBeNull();
    expect(officeModuleForPage('/school/feesx')).toBeNull();
  });

  it('reads a stored list, dropping what it does not know', () => {
    expect(readOfficeModules(['fees', 'nonsense', 'overview'])).toEqual(['overview', 'fees']);
    expect(readOfficeModules(null)).toEqual([]);
  });
});
