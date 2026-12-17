import { Router } from 'express';
import {
  idParamSchema,
  listLeadsQuerySchema,
  updateLeadSchema,
  updateLeadStatusSchema,
  type ListLeadsQuery,
  type UpdateLeadInput,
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

/** The office correcting what a family typed. */
leadRouter.put(
  '/:id',
  manage,
  validate({ params: idParamSchema, body: updateLeadSchema }),
  asyncHandler(async (req, res) => {
    res.json(
      await leads.updateLead(
        params<{ id: string }>(req).id,
        body<UpdateLeadInput>(req),
        req.auth!.userId,
      ),
    );
  }),
);

/** For good: an enquiry is a note to ring somebody, not a record to keep. */
leadRouter.delete(
  '/:id',
  manage,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await leads.deleteLead(params<{ id: string }>(req).id, req.auth!.userId);
    res.status(204).end();
  }),
);
