import { describe, it } from 'vitest';

/** WHETHER SETUP ADDS ASYNC-STORAGE. Test outlines without bodies yet; their names are the contract. */
describe('whether setup adds async-storage', () => {
  it.todo('a bare app gets async-storage only when its newest release declares iOS 15 or higher');
  it.todo(
    'a bare app without it loses the AsyncStorage import and storage from the index, with shouldPersistSelection false'
  );
  it.todo('an unreadable iOS minimum skips async-storage and the run goes on');
  it.todo(
    'an app that declares async-storage keeps its line byte for byte and gets no expo install over it'
  );
});
