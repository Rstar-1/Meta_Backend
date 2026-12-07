import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

process.env.DATABASE ||= "mongodb://localhost:27017/ecom";
process.env.JWT_SECRET ||= "test-jwt-secret";

const require = createRequire(import.meta.url);
const {
  validateRegister,
  validateLogin,
  validateVerifyOtp,
  validateResetPassword,
} = require("../dist/services/auth-service/src/modules/auth/auth.validation.js");
const { validateCreateUser, validateUpdateUser } = require("../dist/services/user-service/src/modules/users/user.validation.js");
const { validateCreateRole, validateUpdateRole } = require("../dist/services/role-service/src/modules/roles/role.validation.js");
const { validateCreateLead, validateUpdateLead } = require("../dist/services/leads-service/src/modules/leads/lead.validation.js");
const { validateLogQuery } = require("../dist/services/logs-service/src/modules/logs/logs.validation.js");
const {
  validateDomainParam,
  validateVpsIdParam,
  validateVpsAction,
  validateDnsUpdateBody,
} = require("../dist/services/hostinger-service/src/modules/hostinger/hostinger.validation.js");

test("auth.validation accepts valid aliases and rejects missing fields", () => {
  assert.doesNotThrow(() =>
    validateRegister({ fullName: "Alice", phoneNumber: "9999999999", password: "secret" })
  );
  assert.throws(() => validateRegister({ email: "a@b.com", password: "secret" }), /Full name/i);
  assert.throws(() => validateRegister({ fullname: "Alice", password: "secret" }), /Email or mobile/i);

  assert.doesNotThrow(() => validateLogin({ identifier: "a@b.com", password: "secret" }));
  assert.throws(() => validateLogin({ password: "secret" }), /Email or mobile/i);

  assert.doesNotThrow(() => validateVerifyOtp({ code: "1234" }));
  assert.throws(() => validateVerifyOtp({}), /OTP/i);

  assert.doesNotThrow(() => validateResetPassword({ password: "newpass" }));
  assert.throws(() => validateResetPassword({ password: "12" }), /at least 4/i);
});

test("user.validation checks create and update constraints", () => {
  assert.doesNotThrow(() =>
    validateCreateUser({ fullName: "Alice", email: "alice@example.com", password: "secret" })
  );
  assert.throws(() => validateCreateUser({ email: "alice@example.com", password: "secret" }), /Full name/i);
  assert.throws(() => validateCreateUser({ fullname: "Alice", password: "secret" }), /Email or mobile/i);
  assert.throws(() => validateCreateUser({ fullname: "Alice", email: "bad", password: "secret" }), /Invalid email/i);
  assert.throws(() => validateCreateUser({ fullname: "Alice", email: "alice@example.com", password: "12" }), /at least 4/i);

  assert.doesNotThrow(() => validateUpdateUser({ email: "alice@example.com", password: "abcd" }));
  assert.throws(() => validateUpdateUser({ email: "not-an-email" }), /Invalid email/i);
  assert.throws(() => validateUpdateUser({ password: "12" }), /at least 4/i);
});

test("role.validation requires a role name on create and valid count on update", () => {
  assert.doesNotThrow(() => validateCreateRole({ rolename: "manager" }));
  assert.doesNotThrow(() => validateCreateRole({ roleName: "vendor" }));
  assert.throws(() => validateCreateRole({}), /Role name is required/i);

  assert.doesNotThrow(() => validateUpdateRole({ count: "5" }));
  assert.throws(() => validateUpdateRole({ count: "abc" }), /valid number/i);
});

test("lead.validation validates required fields, email format, and severity", () => {
  assert.doesNotThrow(() =>
    validateCreateLead({ leadFullName: "Bob", mobileNumber: "9876543210", severity: "HIGH" })
  );
  assert.throws(() => validateCreateLead({ mobile: "9876543210" }), /Lead Full Name/i);
  assert.throws(() => validateCreateLead({ name: "Bob" }), /Mobile Number/i);
  assert.throws(() => validateCreateLead({ name: "Bob", mobile: "987", email: "bad" }), /Invalid email/i);
  assert.throws(
    () => validateCreateLead({ name: "Bob", mobile: "987", severity: "urgent" }),
    /Severity must be one of/i
  );

  assert.doesNotThrow(() => validateUpdateLead({ severity: "low", email: "bob@example.com" }));
  assert.throws(() => validateUpdateLead({ severity: "invalid" }), /Severity must be one of/i);
});

test("logs.validation validates type, lines, level, and order", () => {
  assert.doesNotThrow(() => validateLogQuery({ type: "error", lines: "50", level: "ERROR", order: "desc" }));
  assert.doesNotThrow(() => validateLogQuery({ type: "all", lines: 200, order: "asc" }, true));
  assert.throws(() => validateLogQuery({ type: "unknown" }), /Log type must be one of/i);
  assert.throws(() => validateLogQuery({ type: "all" }, false), /Log type must be one of/i);
  assert.throws(() => validateLogQuery({ lines: "5000" }), /between 1 and 1000/i);
  assert.throws(() => validateLogQuery({ level: "DEBUG" }), /level must be one of/i);
  assert.throws(() => validateLogQuery({ order: "random" }), /asc.*desc/i);
});

test("hostinger.validation validates domains, vps IDs, power actions, and DNS payloads", () => {
  assert.equal(validateDomainParam("Example.COM"), "example.com");
  assert.throws(() => validateDomainParam("invalid_domain"), /Valid domain name/i);

  assert.equal(validateVpsIdParam("1268054"), "1268054");
  assert.throws(() => validateVpsIdParam("abc"), /numeric virtual machine ID/i);

  assert.equal(validateVpsAction("RESTART"), "restart");
  assert.throws(() => validateVpsAction("destroy"), /Action must be one of/i);

  assert.doesNotThrow(() => validateDnsUpdateBody({ zone: [] }));
  assert.throws(() => validateDnsUpdateBody({}), /zone array/i);
});
