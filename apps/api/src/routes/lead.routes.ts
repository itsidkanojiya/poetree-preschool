import { Router } from 'express';
import { z } from 'zod';
import { createLeadSchema, updateLeadStatusSchema, listLeadsQuerySchema } from '@poetree/shared';
import * as leadService from '../services/lead.service.js';
import { authenticateSchool } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js';
import { validateBody, validateQuery } from '../middleware/validation.js';
import { TRPCError } from '@trpc/server';

const router = Router();

// POST /leads — Public, no auth required
router.post('/', validateBody(createLeadSchema), async (req, res) => {
  try {
    const schoolId = req.query.schoolId as string;
    if (!schoolId) {
      return res.status(400).json({ error: 'Missing schoolId' });
    }

    const lead = await leadService.createLead(schoolId, req.body);
    res.status(201).json({
      success: true,
      message: `Thank you! We will contact you at ${lead.parentPhone}`,
      leadId: lead.id,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: err.errors });
    }
    if (err instanceof TRPCError && err.code === 'CONFLICT') {
      return res.status(409).json({ error: err.message });
    }
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /leads — Office only
router.get('/', authenticateSchool, requirePermission('lead:manage'), validateQuery(listLeadsQuerySchema), async (req, res) => {
  try {
    const result = await leadService.listLeads(req.school!.id, req.query as any);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /leads/:id — Office only
router.get('/:id', authenticateSchool, requirePermission('lead:manage'), async (req, res) => {
  try {
    const lead = await leadService.getLead(req.school!.id, req.params.id);
    res.json(lead);
  } catch (err) {
    if (err instanceof TRPCError && err.code === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Lead not found' });
    }
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /leads/:id/status — Office only
router.put('/:id/status', authenticateSchool, requirePermission('lead:manage'), validateBody(updateLeadStatusSchema), async (req, res) => {
  try {
    const lead = await leadService.updateLeadStatus(req.school!.id, req.params.id, req.body);
    res.json(lead);
  } catch (err) {
    if (err instanceof TRPCError && err.code === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Lead not found' });
    }
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /leads/:id/convert — Office only, converts lead to ParentRegistration
router.post('/:id/convert', authenticateSchool, requirePermission('lead:manage'), async (req, res) => {
  try {
    const result = await leadService.convertLeadToRegistration(req.school!.id, req.params.id);
    res.status(201).json({
      success: true,
      message: 'Lead converted to registration',
      registrationId: result.registration.id,
    });
  } catch (err) {
    if (err instanceof TRPCError && err.code === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Lead not found' });
    }
    if (err instanceof TRPCError && err.code === 'CONFLICT') {
      return res.status(409).json({ error: err.message });
    }
    res.status(500).json({ error: 'Server error' });
  }
});

export const leadRouter = router;
