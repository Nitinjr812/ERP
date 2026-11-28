// Must be imported FIRST in every test file: config.ts reads the environment when it loads.

export const TEST_URI = process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/erp_test?replicaSet=rs0&directConnection=true";
process.env.MONGODB_URI = TEST_URI;
process.env.JWT_SECRET = "test-secret-test-secret-test-secret-1234";
process.env.NODE_ENV = "test";
