'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, Input, Select, Textarea } from '@/components/ui/form';
import { type ApiErrorBody, fieldErrors } from '@/lib/api/browser';

export interface SelectOption {
  value: string;
  label: string;
  /** Regroupement visuel (optgroup), ex. l'établissement d'une filière. */
  group?: string;
}

export interface FormFieldConfig {
  name: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'number';
  options?: SelectOption[];
  optional?: boolean;
  hint?: string;
  placeholder?: string;
}

type Values = Record<string, string>;

interface EntityFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  submitLabel: string;
  fields: FormFieldConfig[];
  initialValues?: Values;
  /** Renvoie l'erreur de l'API, ou undefined si l'enregistrement a réussi. */
  onSubmit: (values: Record<string, string | number | null>) => Promise<ApiErrorBody | undefined>;
}

function groupOptions(options: SelectOption[]) {
  const groups = new Map<string, SelectOption[]>();
  for (const option of options) {
    const key = option.group ?? '';
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  return [...groups.entries()];
}

/** Formulaire de création ou de modification, décrit par une liste de champs. */
export function EntityFormDialog({
  open,
  onOpenChange,
  title,
  submitLabel,
  fields,
  initialValues = {},
  onSubmit,
}: EntityFormDialogProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values: Record<string, string | number | null> = {};
    for (const field of fields) {
      const raw = String(data.get(field.name) ?? '').trim();
      if (field.type === 'number') {
        if (raw !== '') values[field.name] = Number(raw);
      } else if (raw === '' && field.optional) {
        values[field.name] = initialValues[field.name] ? '' : null;
      } else {
        values[field.name] = raw;
      }
    }
    for (const [key, value] of Object.entries(values)) if (value === null) delete values[key];

    setPending(true);
    setError(undefined);
    setErrors({});
    const apiError = await onSubmit(values);
    setPending(false);
    if (!apiError) {
      onOpenChange(false);
      return;
    }
    const byField = fieldErrors(apiError);
    const known = Object.fromEntries(Object.entries(byField).filter(([key]) => fields.some((f) => f.name === key)));
    setErrors(known);
    if (Object.keys(known).length === 0) setError(apiError.message);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setError(undefined);
          setErrors({});
        }
        onOpenChange(next);
      }}
      title={title}
    >
      <form onSubmit={handleSubmit} noValidate className="grid gap-5">
        <FormError message={error} />
        {fields.map((field) => (
          <Field key={field.name} label={field.label} hint={field.hint} error={errors[field.name]} optional={field.optional}>
            {(props) => {
              const common = { ...props, name: field.name, defaultValue: initialValues[field.name] ?? '' };
              if (field.type === 'textarea') return <Textarea {...common} rows={3} />;
              if (field.type === 'select') {
                return (
                  <Select {...common} required={!field.optional}>
                    {field.optional ? <option value="">—</option> : <option value="" disabled>Choisir…</option>}
                    {groupOptions(field.options ?? []).map(([group, options]) =>
                      group ? (
                        <optgroup key={group} label={group}>
                          {options.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </optgroup>
                      ) : (
                        options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))
                      ),
                    )}
                  </Select>
                );
              }
              return (
                <Input
                  {...common}
                  type={field.type === 'number' ? 'number' : 'text'}
                  inputMode={field.type === 'number' ? 'numeric' : undefined}
                  min={field.type === 'number' ? 0 : undefined}
                  placeholder={field.placeholder}
                  required={!field.optional}
                />
              );
            }}
          </Field>
        ))}
        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondaire" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? 'Enregistrement…' : submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
