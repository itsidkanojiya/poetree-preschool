import { Router } from 'express';
import {
  idParamSchema,
  listLeadsQuerySchema,
  updateLeadStatusSchema,
  type ListLeadsQuery,
  type UpdateLeadStatusInput,
} from '@poetree/shared';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { body, params, query, validate } from '../middleware/validate.js';
import * as leads from '../services/lead.service.js';

/**
 * Admission enquiries from the gate's QR code, as the office works through
 * them. The family's own side of this is a public route — see public.routes.ts.
 */
export const leadRouter = Router();

const manage = requirePermission('lead:manage');

leadRouter.get(
  '/',
  manage,
  validate({ query: listLeadsQuerySchema }),
  asyncHandler(async (req, res) => {
    res.json(await leads.listLeads(query<ListLeadsQuery>(req)));
  }),
);

leadRouter.get(
  '/:id',
  manage,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await leads.getLead(params<{ id: string }>(req).id));
  }),
);

leadRouter.put(
  '/:id/status',
  manage,
  validate({ params: idParamSchema, body: updateLeadStatusSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await leads.updateLeadStatus(
        params<{ id: string }>(req).id,
        body<UpdateLeadStatusInput>(req),
        req.auth!.userId,
      ),
    );
  }),
);
