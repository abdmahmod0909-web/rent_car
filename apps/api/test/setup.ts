// Force safe, offline settings for every test file (process.env wins over .env).
process.env.PAYMENT_PROVIDER = 'mock';
process.env.TRACKER_API_KEY = 'test-tracker-key';
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = './storage-test';
process.env.TRACKING_INTERVAL_SECONDS = '120';
