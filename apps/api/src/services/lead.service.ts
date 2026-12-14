import { prisma, prismaUnscoped } from '../db/prisma.js';
import { CreateLeadInput, UpdateLeadStatusInput, ListLeadsQuery } from '@poetree/shared';
import { TRPCError } from '@trpc/server';

export async function checkPhoneDuplicate(schoolId: string, phone: string): Promise<boolean> {
  const existing = await prisma.lead.findFirst({
    where: { schoolId, parentPhone: phone },
  });
  return !!existing;
}

export async function createLead(schoolId: string, input: CreateLeadInput) {
  // Check for duplicate phone
  const dup = await checkPhoneDuplicate(schoolId, input.parentPhone);
  if (dup) {
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'A lead with this phone number already exists',
    });
  }

  const lead = await prisma.lead.create({
    data: {
      schoolId,
      parentName: input.parentName,
      parentPhone: input.parentPhone,
      parentEmail: input.parentEmail || null,
      childName: input.childName || null,
      classLevelInterest: input.classLevelInterest || null,
      childAgeMonths: input.childAgeMonths || null,
      status: 'INQUIRED',
    },
  });

  // Audit: use a simple log for now
  console.log(`[Audit] LEAD_CREATED: ${lead.id} at school ${schoolId}`);

  return lead;
}

export async function listLeads(schoolId: string, query: ListLeadsQuery) {
  const { status, search, page, limit } = query;
  const skip = (page - 1) * limit;

  const where: any = { schoolId };
  if (status) where.status = status;
  if (search) {
    where.OR = [
      { parentPhone: { contains: search } },
      { parentName: { contains: search } },
    ];
  }

  const [leads, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.lead.count({ where }),
  ]);

  return { leads, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function getLead(schoolId: string, leadId: string) {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, schoolId },
  });
  if (!lead) throw new TRPCError({ code: 'NOT_FOUND', message: 'Lead not found' });
  return lead;
}

export async function updateLeadStatus(schoolId: string, leadId: string, input: UpdateLeadStatusInput) {
  await getLead(schoolId, leadId); // Verify exists

  const lead = await prisma.lead.update({
    where: { id: leadId },
    data: {
      status: input.status,
      followUpNotes: input.followUpNotes || undefined,
      lastContactedAt: input.status !== 'INQUIRED' ? new Date() : undefined,
    },
  });

  console.log(`[Audit] LEAD_STATUS_UPDATED: ${leadId} to ${input.status}`);

  return lead;
}

export async function convertLeadToRegistration(schoolId: string, leadId: string) {
  const lead = await getLead(schoolId, leadId);

  // Check if already converted
  if (lead.status === 'CONVERTED') {
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'This lead has already been converted',
    });
  }

  // Create a new ParentRegistration with lead data pre-filled
  const registration = await prisma.parentRegistration.create({
    data: {
      schoolId,
      leadId: lead.id,
      studentName: lead.childName || `Child of ${lead.parentName}`,
      guardianName: lead.parentName,
      phone: lead.parentPhone,
      email: lead.parentEmail || undefined,
      passwordHash: '', // Parent will set it on form submission
      status: 'PENDING',
      classLevelId: lead.classLevelInterest || undefined,
    },
  });

  // Mark lead as converted
  await prisma.lead.update({
    where: { id: leadId },
    data: {
      status: 'CONVERTED',
      convertedAt: new Date(),
    },
  });

  console.log(`[Audit] LEAD_CONVERTED: ${leadId} to registration ${registration.id}`);

  return { lead, registration };
}
