import { z } from 'zod';
import { idSchema } from './common.js';

/* -------------------------------------------------------------------------- */
/* Parent and teacher chat                                                    */
/* -------------------------------------------------------------------------- */

/** The same limit as the urgent messages to a family. */
export const CHAT_MESSAGE_MAX_LENGTH = 1000;

/** A message in a chat: the words, trimmed, never empty. */
export const sendChatMessageSchema = z.object({
  body: z.string().trim().min(2).max(CHAT_MESSAGE_MAX_LENGTH),
});
export type SendChatMessageInput = z.infer<typeof sendChatMessageSchema>;

/**
 * Starting a chat about one child with one other person: their teacher, for a
 * parent; a parent, for the office or a teacher. The API works out which.
 */
export const startChatSchema = z.object({
  studentId: idSchema,
  userId: idSchema,
});
export type StartChatInput = z.infer<typeof startChatSchema>;

/** A person in a chat, by name. */
export interface ChatPerson {
  id: string;
  name: string;
}

/** A chat in a list: who it is between, about which child, and what is unread. */
export interface ChatSummary {
  id: string;
  student: { id: string; name: string };
  /** The staff member: the child's teacher, or the office. */
  staff: ChatPerson;
  parent: ChatPerson;
  lastMessageAt: string | null;
  /** Messages from the other side that this person has not read yet. */
  unreadCount: number;
  /** The parent wrote last, and the school has not answered yet. */
  waitingForReply: boolean;
}

/**
 * One message as the chat shows it. A removed message keeps its place, with no
 * words and `deleted` set, so the conversation still reads in order.
 */
export interface ChatMessageView {
  id: string;
  body: string | null;
  deleted: boolean;
  sender: ChatPerson | null;
  createdAt: string;
}

/** A chat with its messages, oldest first. */
export interface ChatDetail extends ChatSummary {
  messages: ChatMessageView[];
}

/** The chats the signed-in person can see, optionally about one child. */
export const listChatsQuerySchema = z.object({
  studentId: idSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});
export type ListChatsQuery = z.infer<typeof listChatsQuerySchema>;
