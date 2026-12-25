export type {
  DeepPartial,
  MockDefinition,
  MockFactory,
  MockSet,
  ModuleExports,
} from '../interface';

// The hidden name a mock shim answers with. `createMockable` makes one shim per module and
// answers this symbol with the module's key, which is how a declaration made by `mock` learns
// which module its import named - without ever being handed a string. `Symbol.for` so two
// copies of this package in one bundle still agree on the same symbol.
export const MOCKED_MODULE_KEY = Symbol.for('sherlo.mockedModuleKey');
