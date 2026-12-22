import '@testing-library/jest-dom/vitest';

// jsdom has no object URLs; images fetched with the token use them.
let objectUrls = 0;
URL.createObjectURL = () => `blob:test/${++objectUrls}`;
URL.revokeObjectURL = () => {};
