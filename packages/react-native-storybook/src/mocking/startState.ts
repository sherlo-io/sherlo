import { isPlainObject } from './mergeDefinitions';
import { hasOwn, isObjectOrFunction, writeUndoably } from './overlay';
import type { DeepPartial, ModuleExports, StartState } from '../interface';

export type { StartState } from '../interface';

// Writes each named field onto `target`, going into a plain-object field that both sides hold so
// the rest of that field stays as it is. Every write is undone, newest first, when the mocks clear.
function writeFields(target: ModuleExports, fields: ModuleExports): void {
  Reflect.ownKeys(fields).forEach((key) => {
    const value = fields[key];
    const current = hasOwn(target, key) ? target[key] : undefined;
    if (isPlainObject(value) && isObjectOrFunction(current)) {
      writeFields(current, value);
      return;
    }
    writeUndoably(target, key, () => Reflect.set(target, key, value));
  });
}

export function startState<T extends object>(target: T, fields: DeepPartial<T>): StartState {
  return { activate: () => writeFields(target as ModuleExports, fields as ModuleExports) };
}
