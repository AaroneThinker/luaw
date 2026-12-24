import type {} from '@testing-library/jest-dom/vitest';
import * as matchers from '@testing-library/jest-dom/matchers';

// Add the jest-dom matchers to the runner's own `expect` (globals: true).
// `@testing-library/jest-dom/vitest` extends whatever "vitest" it imports,
// and on Windows a shell started in "c:\Users\..." (lower-case drive) can
// load a second copy of vitest, leaving the tests' `expect` without them.
expect.extend(matchers);

// jsdom has no object URLs; images fetched with the token use them.
let objectUrls = 0;
URL.createObjectURL = () => `blob:test/${++objectUrls}`;
URL.revokeObjectURL = () => {};
