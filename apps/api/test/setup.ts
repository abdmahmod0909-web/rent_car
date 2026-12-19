// Force safe, offline settings for every test file (process.env wins over .env).
process.env.PAYMENT_PROVIDER = 'mock';
// The gateway suites cover the optional online checkout; store-fees.e2e.spec.ts covers the default (pay the store directly).
process.env.ONLINE_PAYMENTS = 'true';
process.env.CLIQ_ALIAS = 'TESTALIAS';
process.env.TRACKER_API_KEY = 'test-tracker-key';
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = './storage-test';
process.env.TRACKING_INTERVAL_SECONDS = '120';
