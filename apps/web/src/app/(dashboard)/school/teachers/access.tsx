'use client';

import { useActionState, useState } from 'react';
import { OFFICE_MODULES, OFFICE_MODULE_INFO, type OfficeModule } from '@poetree/shared';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form';
import { KeptForm, PendingButton } from '@/components/ui/kept-form';
import { Toast } from '@/components/ui/toast';
import { setOfficeModulesAction, type AccessState } from './access-actions';

/**
 * What a teacher can open besides their own classes: one switch per office
 * module. The button says how many are on; the dialog switches them.
 */
export function OfficeAccessButton({
  userId,
  name,
  modules,
}: {
  userId: string;
  name: string;
  modules: OfficeModule[];
}) {
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState<OfficeModule[]>(modules);
  const [state, formAction, pending] = useActionState<AccessState, FormData>(
    async (previous, formData) => {
      const next = await setOfficeModulesAction(userId, name, previous, formData);
      if (next.success) setOpen(false);
      return next;
    },
    {},
  );

  const toggle = (module: OfficeModule) =>
    setOn((current) =>
      current.includes(module) ? current.filter((m) => m !== module) : [...current, module],
    );

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOn(modules);
          setOpen(true);
        }}
        className={`inline-flex min-h-[36px] items-center whitespace-nowrap rounded-full px-3 text-sm font-semibold ring-1 ring-inset transition-colors ${
          modules.length > 0
            ? 'bg-violet-50 text-violet-800 ring-violet-200 hover:bg-violet-100'
            : 'bg-white text-slate-600 ring-navy-950/15 hover:bg-slate-50'
        }`}
      >
        {modules.length === 0
          ? 'Own classes only'
          : `${modules.length} office module${modules.length === 1 ? '' : 's'}`}
      </button>
      <Toast message={state.success} />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`What ${name} can open`}
        description="Besides their own classes. Each module switched on works for them in this portal as it does for you, for the whole school. Teachers, Settings and deleting anything stay with you."
      >
        <KeptForm action={formAction} className="space-y-4">
          <FormError message={state.error} />
          <fieldset>
            <legend className="sr-only">Office modules</legend>
            <ul className="grid gap-2 sm:grid-cols-2">
              {OFFICE_MODULES.map((module) => {
                const info = OFFICE_MODULE_INFO[module];
                const checked = on.includes(module);
                return (
                  <li key={module}>
                    <label
                      className={`flex min-h-[64px] cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 ring-inset transition-colors ${
                        checked
                          ? 'bg-violet-50 ring-violet-300'
                          : 'bg-white ring-navy-950/10 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        name="module"
                        value={module}
                        checked={checked}
                        onChange={() => toggle(module)}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-violet-600"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-navy-950">
                          {info.label}
                        </span>
                        <span className="block text-xs leading-snug text-slate-600">
                          {info.description}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              {on.length === 0 ? 'Nothing switched on.' : `${on.length} switched on.`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="min-h-[44px] rounded-xl px-4 text-sm font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <PendingButton pending={pending} pendingLabel="Saving…">
                Save
              </PendingButton>
            </div>
          </div>
        </KeptForm>
      </Dialog>
    </>
  );
}
