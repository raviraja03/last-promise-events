import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { ApiError } from '@lp/api-client';

/**
 * Maps a server validation error (`fields`) onto form fields. Returns the message to show above
 * the form, or null when every error landed on a field.
 */
export function applyApiError<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, known: readonly Path<T>[]): string | null {
  if (error instanceof ApiError && error.fields) {
    let unplaced = false;
    for (const [field, messages] of Object.entries(error.fields)) {
      if ((known as readonly string[]).includes(field)) setError(field as Path<T>, { message: messages[0] });
      else unplaced = true;
    }
    return unplaced ? error.message : null;
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}
