import type { NextFunction, Request, Response } from 'express';
import { officeAccessFor } from '@poetree/shared';
import { getRequestContext, runWithRequestContext } from '../context/requestContext.js';
import { ApiError } from '../lib/apiError.js';
import { officeModulesOf } from '../services/teacher.service.js';

/** Sent by the portal on every request: "this is office work". */
export const OFFICE_HEADER = 'x-poetree-office';

/**
 * A teacher working in an office module the School Admin switched on for them.
 *
 * For that request they act as the School Admin — the role checks, the
 * services' whole-school views — while the request stays theirs: audit
 * entries and anything else recorded name the teacher's own account.
 *
 * Only for requests that ask as the office, which the portal does and the app
 * never does: a teacher's app behaves the same whatever is switched on. The
 * header grants nothing by itself — the switches are read from the database on
 * every request, so switching one off takes effect at once.
 *
 * Must run after `tenantContext`.
 */
export function officeAccess(req: Request, _res: Response, next: NextFunction): void {
  const auth = req.auth;
  if (!auth || auth.role !== 'TEACHER' || req.get(OFFICE_HEADER) !== '1') {
    next();
    return;
  }

  const access = officeAccessFor(req.method, req.path);
  if (access.kind === 'none') {
    next();
    return;
  }

  officeModulesOf(auth.userId)
    .then((held) => {
      if (access.kind === 'admin_only') {
        // Only worth saying to a teacher who holds the module: anyone else is
        // refused the ordinary way.
        if (held.includes(access.module)) {
          next(ApiError.forbidden('Only the school admin can do this. Ask them to.'));
          return;
        }
        next();
        return;
      }

      const opens =
        access.kind === 'any' ? held.length > 0 : access.modules.some((m) => held.includes(m));
      if (!opens) {
        next();
        return;
      }

      const context = getRequestContext();
      if (!context) {
        next(ApiError.unauthenticated());
        return;
      }
      req.auth = { ...auth, role: 'SCHOOL_ADMIN' };
      runWithRequestContext({ ...context, role: 'SCHOOL_ADMIN' }, () => next());
    })
    .catch(next);
}
