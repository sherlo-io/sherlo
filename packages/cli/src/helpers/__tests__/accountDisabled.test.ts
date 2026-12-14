import { describe, it } from 'vitest';

// Shells for task bts-cli-account-disabled (epic block-throwaway-signups). Each `it.todo` becomes a real `it(...)` with the exact same name.
describe('a disabled account stops every command', () => {
  it.todo('prints the account-disabled line and exits 1 for every command that calls the service');
});
