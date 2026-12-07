import { Router } from 'express';
import {
  idParamSchema,
  listFamilyMessagesQuerySchema,
  sendFamilyMessageSchema,
  type ListFamilyMessagesQuery,
  type SendFamilyMessageInput,
} from '@poetree/shared';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { ApiError } from '../lib/apiError.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { body, params, query, validate } from '../middleware/validate.js';
import * as messages from '../services/familyMessage.service.js';

/**
 * Messages from the school to one child's family. The office and teachers
 * send them and see what they sent; the parents read their own.
 */
export const familyMessageRouter = Router();

const send = requirePermission('family_message:send');

familyMessageRouter.post(
  '/',
  send,
  validate({ body: sendFamilyMessageSchema }),
  asyncHandler(async (req, res) => {
    res
      .status(201)
      .json(await messages.sendFamilyMessage(body<SendFamilyMessageInput>(req), req.auth!.userId));
  }),
);

familyMessageRouter.get(
  '/',
  send,
  validate({ query: listFamilyMessagesQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await messages.listFamilyMessages(query<ListFamilyMessagesQuery>(req)));
  }),
);

/** The signed-in parent's own messages, unread first. */
familyMessageRouter.get(
  '/mine',
  asyncHandler(async (req, res) => {
    if (req.auth!.role !== 'PARENT') throw ApiError.forbidden('Only for parents');
    res.json(await messages.myFamilyMessages(req.auth!.userId));
  }),
);

/** The parent has read it. */
familyMessageRouter.post(
  '/:id/read',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await messages.markFamilyMessageRead(params<{ id: string }>(req).id, req.auth!.userId);
    res.status(204).end();
  }),
);
