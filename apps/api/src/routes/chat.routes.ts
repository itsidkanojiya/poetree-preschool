import { Router } from 'express';
import {
  idParamSchema,
  listChatsQuerySchema,
  sendChatMessageSchema,
  startChatSchema,
  type ListChatsQuery,
  type SendChatMessageInput,
  type StartChatInput,
} from '@poetree/shared';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { chatSendLimiter } from '../middleware/chatSendLimiter.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { body, params, query, validate } from '../middleware/validate.js';
import * as chats from '../services/chat.service.js';

/**
 * Chats between a child's parent and their teacher, or the office. Every route
 * here is open to the three people who may chat at all; the service decides
 * which chats each of them can see.
 */
export const chatRouter = Router();

const access = requirePermission('chat:send');

chatRouter.get(
  '/',
  access,
  validate({ query: listChatsQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await chats.listChats(query<ListChatsQuery>(req)));
  }),
);

chatRouter.post(
  '/',
  access,
  validate({ body: startChatSchema }),
  asyncHandler(async (req, res) => {
    const started = await chats.startChat(body<StartChatInput>(req));
    res.status(started.created ? 201 : 200).json(started.chat);
  }),
);

/** The child's teachers and the school office, so a parent can start a chat. */
chatRouter.get(
  '/staff/:id',
  access,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await chats.chatStaffFor(params<{ id: string }>(req).id));
  }),
);

/** The parents of a child, so a teacher can start a chat with one of them. */
chatRouter.get(
  '/family/:id',
  access,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await chats.childFamily(params<{ id: string }>(req).id));
  }),
);

chatRouter.get(
  '/:id',
  access,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await chats.chatDetail(params<{ id: string }>(req).id));
  }),
);

chatRouter.post(
  '/:id/messages',
  access,
  chatSendLimiter,
  validate({ params: idParamSchema, body: sendChatMessageSchema }),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(
        await chats.sendChatMessage(
          params<{ id: string }>(req).id,
          body<SendChatMessageInput>(req),
        ),
      );
  }),
);

chatRouter.post(
  '/:id/read',
  access,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await chats.markChatRead(params<{ id: string }>(req).id);
    res.status(204).end();
  }),
);

chatRouter.delete(
  '/messages/:id',
  access,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await chats.removeChatMessage(params<{ id: string }>(req).id);
    res.status(204).end();
  }),
);
