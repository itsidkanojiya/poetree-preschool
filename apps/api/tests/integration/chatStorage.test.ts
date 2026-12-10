import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  isDatabaseReachable,
  resetDatabase,
  seedBaseline,
  seedSchool,
  type TestSchool,
} from '../helpers/db.js';
import { disconnectPrisma, prismaUnscoped as db, TENANT_MODELS } from '../../src/db/prisma.js';

const dbUp = await isDatabaseReachable();

/**
 * Parent and teacher chat, step 2: the tables that hold it. A conversation is
 * one child, one teacher and one parent; its messages and each person's read
 * position hang off it. Every table is school-scoped, so a school never reads
 * another school's chats.
 */
describe.skipIf(!dbUp)('chat storage', () => {
  let school: TestSchool;

  beforeAll(async () => {
    await resetDatabase();
    const baseline = await seedBaseline();
    school = await seedSchool(baseline, 'chat', 'Chat Preschool');
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it('holds all three tables in the school scope', () => {
    expect(TENANT_MODELS.has('ChatConversation')).toBe(true);
    expect(TENANT_MODELS.has('ChatMessage')).toBe(true);
    expect(TENANT_MODELS.has('ChatReadState')).toBe(true);
  });

  it('keeps one conversation per child and teacher', async () => {
    const conversation = await db.chatConversation.create({
      data: {
        schoolId: school.id,
        studentId: school.studentId,
        staffUserId: school.teacherId,
        parentUserId: school.adminId,
      },
    });
    await expect(
      db.chatConversation.create({
        data: {
          schoolId: school.id,
          studentId: school.studentId,
          staffUserId: school.teacherId,
          parentUserId: school.adminId,
        },
      }),
    ).rejects.toThrow();
    expect(conversation.id).toBeTruthy();
  });

  it('stores a message with who sent it, and a read position per person', async () => {
    const conversation = await db.chatConversation.findFirstOrThrow({
      where: { schoolId: school.id },
    });
    const message = await db.chatMessage.create({
      data: {
        schoolId: school.id,
        conversationId: conversation.id,
        senderUserId: school.teacherId,
        body: 'Aarav had a good day.',
      },
    });
    const read = await db.chatReadState.create({
      data: {
        schoolId: school.id,
        conversationId: conversation.id,
        userId: school.adminId,
        lastReadAt: new Date(),
      },
    });

    expect(message.deletedAt).toBeNull();
    expect(read.userId).toBe(school.adminId);
    // One read position per person in a conversation.
    await expect(
      db.chatReadState.create({
        data: {
          schoolId: school.id,
          conversationId: conversation.id,
          userId: school.adminId,
          lastReadAt: new Date(),
        },
      }),
    ).rejects.toThrow();
  });
});
