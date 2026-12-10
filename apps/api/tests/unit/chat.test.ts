import { describe, expect, it } from 'vitest';
import {
  CHAT_MESSAGE_MAX_LENGTH,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  officeModuleForPage,
  sendChatMessageSchema,
  startChatSchema,
} from '@poetree/shared';

/**
 * Parent and teacher chat, step 1: the shared rules the API and both apps
 * depend on. Written before the code that makes them pass.
 */

const CHILD = 'cjld2cyuq0000t3rmniod1foy';
const PERSON = 'cjld2cyuq0001t3rmniod1foz';

describe('chat: sending a message', () => {
  it('trims the words and keeps them', () => {
    const parsed = sendChatMessageSchema.parse({ body: '   Aarav was unwell today.  ' });
    expect(parsed.body).toBe('Aarav was unwell today.');
  });

  it('refuses an empty message or a single letter', () => {
    expect(sendChatMessageSchema.safeParse({ body: '' }).success).toBe(false);
    expect(sendChatMessageSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(sendChatMessageSchema.safeParse({ body: 'k' }).success).toBe(false);
  });

  it('caps a message at the same 1000 characters as the urgent messages', () => {
    expect(CHAT_MESSAGE_MAX_LENGTH).toBe(1000);
    const atLimit = 'a'.repeat(1000);
    expect(sendChatMessageSchema.safeParse({ body: atLimit }).success).toBe(true);
    expect(sendChatMessageSchema.safeParse({ body: `${atLimit}a` }).success).toBe(false);
  });
});

describe('chat: starting a conversation', () => {
  it('needs the child and the other person, and nothing else', () => {
    expect(startChatSchema.safeParse({ studentId: CHILD, userId: PERSON }).success).toBe(true);
    expect(startChatSchema.safeParse({ studentId: CHILD }).success).toBe(false);
    expect(startChatSchema.safeParse({ userId: PERSON }).success).toBe(false);
    expect(startChatSchema.safeParse({ studentId: 'not-an-id', userId: PERSON }).success).toBe(
      false,
    );
  });
});

describe('chat: permissions', () => {
  it('defines the send and the office-wide permissions', () => {
    expect(PERMISSIONS).toContain('chat:send');
    expect(PERMISSIONS).toContain('chat:manage');
  });

  it('gives sending to parents, teachers and the office, and oversight to the office only', () => {
    const grantedTo = (permission: string) =>
      Object.entries(ROLE_PERMISSIONS)
        .filter(([, list]) => (list as readonly string[]).includes(permission))
        .map(([role]) => role);

    expect(grantedTo('chat:send').sort()).toEqual(['PARENT', 'SCHOOL_ADMIN', 'TEACHER'].sort());
    expect(grantedTo('chat:manage')).toEqual(['SCHOOL_ADMIN']);
  });
});

describe('chat: where it lives in the office', () => {
  it('sits under the notices and messages switch, as the office page does', () => {
    expect(officeModuleForPage('/school/conversations')).toBe('notices');
  });
});
