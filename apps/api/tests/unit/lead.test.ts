import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { prisma } from '../../src/db/prisma.js';
import * as leadService from '../../src/services/lead.service.js';
import { LEAD_STATUSES } from '@poetree/shared';

describe('Lead Service', () => {
  let schoolId: string;

  beforeEach(async () => {
    // Create test school
    const school = await prisma.school.create({
      data: {
        name: 'Test School',
        code: 'test' + Date.now(),
        slug: 'test-' + Date.now(),
        publicationId: (await prisma.publication.findFirst()).id,
      },
    });
    schoolId = school.id;
  });

  it('creates a lead with valid input', async () => {
    const lead = await leadService.createLead(schoolId, {
      parentName: 'John Doe',
      parentPhone: '9876543210',
      parentEmail: 'john@example.com',
      childName: 'Jane',
      classLevelInterest: null,
      childAgeMonths: 36,
    });

    expect(lead.parentPhone).toBe('9876543210');
    expect(lead.status).toBe('INQUIRED');
    expect(lead.schoolId).toBe(schoolId);
  });

  it('rejects duplicate phone per school', async () => {
    await leadService.createLead(schoolId, {
      parentName: 'John',
      parentPhone: '9876543210',
      parentEmail: null,
      childName: null,
      classLevelInterest: null,
      childAgeMonths: null,
    });

    await expect(
      leadService.createLead(schoolId, {
        parentName: 'Jane',
        parentPhone: '9876543210',
        parentEmail: null,
        childName: null,
        classLevelInterest: null,
        childAgeMonths: null,
      })
    ).rejects.toThrow('already exists');
  });

  it('allows same phone in different schools', async () => {
    const school2 = await prisma.school.create({
      data: {
        name: 'School 2',
        code: 'test2' + Date.now(),
        slug: 'test2-' + Date.now(),
        publicationId: (await prisma.publication.findFirst()).id,
      },
    });

    await leadService.createLead(schoolId, {
      parentName: 'John',
      parentPhone: '9876543210',
      parentEmail: null,
      childName: null,
      classLevelInterest: null,
      childAgeMonths: null,
    });

    const lead2 = await leadService.createLead(school2.id, {
      parentName: 'John',
      parentPhone: '9876543210',
      parentEmail: null,
      childName: null,
      classLevelInterest: null,
      childAgeMonths: null,
    });

    expect(lead2).toBeDefined();
    expect(lead2.schoolId).toBe(school2.id);
  });

  it('filters leads by status', async () => {
    const lead1 = await leadService.createLead(schoolId, {
      parentName: 'A',
      parentPhone: '1111111111',
      parentEmail: null,
      childName: null,
      classLevelInterest: null,
      childAgeMonths: null,
    });

    const lead2 = await leadService.createLead(schoolId, {
      parentName: 'B',
      parentPhone: '2222222222',
      parentEmail: null,
      childName: null,
      classLevelInterest: null,
      childAgeMonths: null,
    });

    await leadService.updateLeadStatus(schoolId, lead2.id, {
      status: 'CONTACTED',
      followUpNotes: null,
    });

    const result = await leadService.listLeads(schoolId, {
      status: 'CONTACTED',
      page: 1,
      limit: 10,
    });

    expect(result.leads).toHaveLength(1);
    expect(result.leads[0].id).toBe(lead2.id);
  });

  it('converts lead to registration', async () => {
    const lead = await leadService.createLead(schoolId, {
      parentName: 'John',
      parentPhone: '9876543210',
      parentEmail: 'john@example.com',
      childName: 'Jane',
      classLevelInterest: null,
      childAgeMonths: null,
    });

    const result = await leadService.convertLeadToRegistration(schoolId, lead.id);

    expect(result.registration.leadId).toBe(lead.id);
    expect(result.registration.guardianName).toBe('John');
    expect(result.registration.phone).toBe('9876543210');
    expect(result.registration.status).toBe('PENDING');
  });

  it('prevents double conversion of same lead', async () => {
    const lead = await leadService.createLead(schoolId, {
      parentName: 'John',
      parentPhone: '9876543210',
      parentEmail: null,
      childName: null,
      classLevelInterest: null,
      childAgeMonths: null,
    });

    await leadService.convertLeadToRegistration(schoolId, lead.id);

    await expect(
      leadService.convertLeadToRegistration(schoolId, lead.id)
    ).rejects.toThrow('already been converted');
  });
});
