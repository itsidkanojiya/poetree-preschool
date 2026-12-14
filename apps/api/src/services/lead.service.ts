import type { Prisma } from '@prisma/client';
import {
  normalisePhone,
  type CreateLeadInput,
  type LeadSummary,
  type ListLeadsQuery,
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
  parentName: true,
  parentPhone: true,
  parentEmail: true,
  childName: true,
  childAgeMonths: true,
  status: true,
  followUpNotes: true,
  lastContactedAt: true,
  convertedAt: true,
  createdAt: true,
  classLevel: { select: { id: true, name: true } },
} satisfies Prisma.LeadSelect;

type SummaryRow = Prisma.LeadGetPayload<{ select: typeof summarySelect }>;

function toSummary(row: SummaryRow): LeadSummary {
  return {
    id: row.id,
    parentName: row.parentName,
    parentPhone: row.parentPhone,
    parentEmail: row.parentEmail,
    childName: row.childName,
    classLevel: row.classLevel,
    childAgeMonths: row.childAgeMonths,
    status: row.status,
    followUpNotes: row.followUpNotes,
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
  const parentPhone = normalisePhone(input.parentPhone);

  const existing = await prismaUnscoped.lead.findFirst({
    where: { schoolId: school.id, parentPhone },
    select: { id: true },
  });
  if (existing) return { received: true };

  // A standard the publisher has retired, or one invented by hand, is dropped
  // rather than refused: the number is the part worth keeping.
  const classLevelId = input.classLevelId
    ? ((
        await prismaUnscoped.classLevel.findFirst({
          where: { id: input.classLevelId, isActive: true },
          select: { id: true },
        })
      )?.id ?? null)
    : null;

  const created = await prismaUnscoped.lead.create({
    data: {
      schoolId: school.id,
      parentName: input.parentName,
      parentPhone,
      parentEmail: input.parentEmail ?? null,
      childName: input.childName ?? null,
      classLevelId,
      childAgeMonths: input.childAgeMonths ?? null,
    },
    select: { id: true },
  });

  await writeAuditLog({
    action: 'LEAD_CREATED',
    entity: 'Lead',
    entityId: created.id,
    schoolId: school.id,
    metadata: { source: 'QR' },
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
      { parentName: { contains: query.search } },
      { childName: { contains: query.search } },
      ...(digits ? [{ parentPhone: { contains: digits } }] : []),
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
