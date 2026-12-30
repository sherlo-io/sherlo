import { AuthError, CodedRequestError } from '../../helpers';

/** The code a failed read is reported by: the service's own where it gave one. */
export default function causeCodeOf(error: unknown): string {
  if (error instanceof AuthError) return 'authRefused';
  if (error instanceof CodedRequestError) return error.code;
  return 'requestFailed';
}
