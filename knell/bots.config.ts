import base from './playwright.config';
// The two long bots, kept apart from the quick suite.
export default { ...base, testDir: './tests/bots', testIgnore: [], timeout: 600_000, workers: 2 };
