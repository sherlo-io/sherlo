import * as vm from 'vm';

/**
 * Runs a script's source as a bundler runs it: the body of a function that is handed `values` under
 * their own names.
 */
export function runSource(source: string, values: Record<string, unknown>): void {
  const names = Object.keys(values).join(', ');
  vm.runInThisContext(`(function (${names}) {${source}\n})`)(...Object.values(values));
}
