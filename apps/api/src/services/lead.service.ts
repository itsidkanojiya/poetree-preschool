import type { Prisma } from '@prisma/client';
import {
  normalisePhone,
  type CreateLeadInput,
  type LeadSummary,
  type ListLeadsQuery,
  type UpdateLeadInput,
  type Paginated,
  type UpdateLeadStatusInput,
} from '@poetree/shared';
import { prisma, prismaUnscoped } from '../db/prisma.js';
import { requireSchoolId } from '../context/requestContext.js';
import { ApiError } from '../lib/apiError.js';
import { paginate, toSkipTake } from '../lib/pagination.js';
import { writeAuditLog } from './audit.service.js';
import { registeringSchool } from './registration.service.js';

/**
 * Admission enquiries from the QR code on the school's gate.
 *
 * A family scans it, leaves a name and a number, and the office rings them
 * back. Nothing here creates an account or a child record — an enquiry is only
 * a note to call someone, and the office admits the family through the ordinary
 * Add-student form once it has spoken to them.
 */

const summarySelect = {
  id: true,
  studentFirstName: true,
  studentMiddleName: true,
  studentLastName: true,
  studentDateOfBirth: true,
  bloodGroup: true,
  guardianName: true,
  relation: true,
  phone: true,
  email: true,
  address: true,
  fatherName: true,
  secondContactRelation: true,
  motherName: true,
  motherPhone: true,
  motherEmail: true,
  status: true,
  followUpNotes: true,
  remindOn: true,
  lastContactedAt: true,
  convertedAt: true,
  createdAt: true,
  classLevel: { select: { id: true, name: true } },
} satisfies Prisma.LeadSelect;

type SummaryRow = Prisma.LeadGetPayload<{ select: typeof summarySelect }>;

function toSummary(row: SummaryRow): LeadSummary {
  return {
    id: row.id,
    student: {
      firstName: row.studentFirstName,
      middleName: row.studentMiddleName,
      lastName: row.studentLastName,
      dateOfBirth: row.studentDateOfBirth?.toISOString() ?? null,
      bloodGroup: row.bloodGroup,
      classLevel: row.classLevel,
    },
    guardianName: row.guardianName,
    relation: row.relation,
    phone: row.phone,
    email: row.email,
    address: row.address,
    fatherName: row.fatherName,
    secondContact: {
      relation: row.secondContactRelation,
      name: row.motherName,
      phone: row.motherPhone,
      email: row.motherEmail,
    },
    status: row.status,
    followUpNotes: row.followUpNotes,
    remindOn: row.remindOn?.toISOString().slice(0, 10) ?? null,
    lastContactedAt: row.lastContactedAt?.toISOString() ?? null,
    convertedAt: row.convertedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * A family's own enquiry, left without signing in.
 *
 * Unscoped on purpose: there is no tenant context on a public request, so the
 * school is resolved from its code the way the registration form does, which
 * also refuses a school whose access has lapsed.
 *
 * A second enquiry from the same number is accepted and changes nothing. The
 * office already has the number, and a parent who taps the button twice should
 * not meet an error — nor should a stranger who guesses a number be able to
 * rewrite what a family told the school.
 */
export async function submitLead(
  schoolCode: string,
  input: CreateLeadInput,
): Promise<{ received: true }> {
  const school = await registeringSchool(schoolCode);
  const phone = normalisePhone(input.phone);

  // A standard the publisher has retired, or one invented by hand, is dropped
  // rather than refused: the rest of the form is worth more than the box the
  // family may have guessed at.
  const classLevelId = input.classLevelId
    ? ((
        await prismaUnscoped.classLevel.findFirst({
          where: { id: input.classLevelId, isActive: true },
          select: { id: true },
        })
      )?.id ?? null)
    : null;

  const details = {
    studentFirstName: input.studentFirstName,
    studentMiddleName: input.studentMiddleName ?? null,
    studentLastName: input.studentLastName ?? null,
    studentDateOfBirth: input.studentDateOfBirth,
    bloodGroup: input.bloodGroup ?? null,
    classLevelId,
    guardianName: input.guardianName,
    relation: input.relation,
    email: input.email,
    address: input.address,
    fatherName: input.fatherName ?? null,
    secondContactRelation: input.secondContactRelation,
    motherName: input.motherName ?? null,
    motherPhone: normalisePhone(input.motherPhone),
    motherEmail: input.motherEmail ?? null,
  };

  // Sending it again replaces what was said, so a family who mistyped can put
  // it right themselves rather than ringing the school about a form. What the
  // office has done with the enquiry — its status, its notes, whether they
  // have been rung — is the office's and is left alone.
  const existing = await prismaUnscoped.lead.findFirst({
    where: { schoolId: school.id, phone },
    select: { id: true },
  });

  const lead = existing
    ? await prismaUnscoped.lead.update({
        where: { id: existing.id },
        data: details,
        select: { id: true },
      })
    : await prismaUnscoped.lead.create({
        data: { schoolId: school.id, phone, ...details },
        select: { id: true },
      });

  await writeAuditLog({
    action: 'LEAD_CREATED',
    entity: 'Lead',
    entityId: lead.id,
    schoolId: school.id,
    metadata: { source: 'QR', amended: existing !== null },
  });

  // Says only that it arrived. The reply to a stranger never confirms whether
  // this number was already known to the school.
  return { received: true };
}

export async function listLeads(query: ListLeadsQuery): Promise<Paginated<LeadSummary>> {
  const where: Prisma.LeadWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.search) {
    const digits = query.search.replace(/[^0-9]/g, '');
    where.OR = [
      { guardianName: { contains: query.search } },
      { studentFirstName: { contains: query.search } },
      { studentLastName: { contains: query.search } },
      ...(digits ? [{ phone: { contains: digits } }] : []),
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      select: summarySelect,
      orderBy: { createdAt: 'desc' },
      ...toSkipTake(query),
    }),
    prisma.lead.count({ where }),
  ]);
  return paginate(rows.map(toSummary), total, query);
}

export async function getLead(leadId: string): Promise<LeadSummary> {
  const row = await prisma.lead.findFirst({ where: { id: leadId }, select: summarySelect });
  if (!row) throw ApiError.notFound('Enquiry not found');
  return toSummary(row);
}

/**
 * Where the office has got to with a family: rung them, they are interested,
 * they have joined, they are not coming.
 *
 * CONVERTED records when the family was admitted, which is what tells the
 * school how much the QR code at the gate is worth.
 */
export async function updateLeadStatus(
  leadId: string,
  input: UpdateLeadStatusInput,
  actorUserId: string,
): Promise<LeadSummary> {
  const schoolId = requireSchoolId();
  const before = await prisma.lead.findFirst({
    where: { id: leadId },
    select: { id: true, status: true },
  });
  if (!before) throw ApiError.notFound('Enquiry not found');

  const updated = await prisma.lead.update({
    where: { id: before.id },
    data: {
      status: input.status,
      ...(input.followUpNotes === undefined ? {} : { followUpNotes: input.followUpNotes }),
      ...(input.remindOn === undefined ? {} : { remindOn: input.remindOn }),
      // Anything past "nobody has called them" means somebody just did.
      ...(input.status === 'INQUIRED' ? {} : { lastContactedAt: new Date() }),
      convertedAt: input.status === 'CONVERTED' ? new Date() : null,
    },
    select: summarySelect,
  });

  await writeAuditLog({
    action: 'LEAD_STATUS_UPDATED',
    entity: 'Lead',
    entityId: before.id,
    schoolId,
    actorUserId,
    before: { status: before.status },
    after: { status: input.status },
  });

  return toSummary(updated);
}

/**
 * The office correcting what a family typed.
 *
 * The number is the enquiry's identity — the unique index is on it — so
 * changing it to one the school already holds is refused by name rather than
 * by a constraint error nobody can read.
 */
export async function updateLead(
  leadId: string,
  input: UpdateLeadInput,
  actorUserId: string,
): Promise<LeadSummary> {
  const schoolId = requireSchoolId();
  const existing = await prisma.lead.findFirst({ where: { id: leadId }, select: { id: true } });
  if (!existing) throw ApiError.notFound('Enquiry not found');

  const phone = normalisePhone(input.phone);
  const clash = await prisma.lead.findFirst({
    where: { phone, id: { not: existing.id } },
    select: { guardianName: true },
  });
  if (clash) {
    throw ApiError.conflict(`${clash.guardianName} already enquired from that number.`);
  }

  const classLevelId = input.classLevelId
    ? ((
        await prisma.classLevel.findFirst({
          where: { id: input.classLevelId, isActive: true },
          select: { id: true },
        })
      )?.id ?? null)
    : null;

  const updated = await prisma.lead.update({
    where: { id: existing.id },
    data: {
      studentFirstName: input.studentFirstName,
      studentMiddleName: input.studentMiddleName ?? null,
      studentLastName: input.studentLastName ?? null,
      studentDateOfBirth: input.studentDateOfBirth,
      bloodGroup: input.bloodGroup ?? null,
      classLevelId,
      guardianName: input.guardianName,
      relation: input.relation,
      phone,
      email: input.email,
      address: input.address,
      fatherName: input.fatherName ?? null,
      secondContactRelation: input.secondContactRelation,
      motherName: input.motherName ?? null,
      motherPhone: normalisePhone(input.motherPhone),
      motherEmail: input.motherEmail ?? null,
    },
    select: summarySelect,
  });

  await writeAuditLog({
    action: 'LEAD_UPDATED',
    entity: 'Lead',
    entityId: existing.id,
    schoolId,
    actorUserId,
  });

  return toSummary(updated);
}

/**
 * For good. An enquiry is a note to ring somebody, not a record the school is
 * obliged to keep, and a list full of wrong numbers is worse than a short one.
 */
export async function deleteLead(leadId: string, actorUserId: string): Promise<void> {
  const schoolId = requireSchoolId();
  const lead = await prisma.lead.findFirst({
    where: { id: leadId },
    select: { id: true, guardianName: true, phone: true },
  });
  if (!lead) throw ApiError.notFound('Enquiry not found');

  await prisma.lead.delete({ where: { id: lead.id } });
  await writeAuditLog({
    action: 'LEAD_DELETED',
    entity: 'Lead',
    entityId: lead.id,
    schoolId,
    actorUserId,
    before: { guardianName: lead.guardianName, phone: lead.phone },
  });
}

/**
 * Enquiries the office meant to ring by today and has not finished with.
 *
 * Converted and rejected enquiries are done with, whatever date is still on
 * them, so they never keep the count up.
 */
export async function dueCount(): Promise<number> {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return prisma.lead.count({
    where: {
      remindOn: { lte: today },
      status: { notIn: ['CONVERTED', 'REJECTED'] },
    },
  });
}
