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
const {
  validateCreateProject,
  validateUpdateProject,
  parseSpecifications,
  normalizeProjectType,
} = require("../dist/services/project-service/src/modules/projects/project.validation.js");
const {
  validateOwnerParam,
  validateRepoParam,
  parsePerPage,
} = require("../dist/services/github-service/src/modules/github/github.validation.js");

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

test("project.validation validates title, type aliases, and specifications", () => {
  assert.equal(normalizeProjectType("GitHub"), "github");
  assert.equal(normalizeProjectType("social"), "socialmedia");
  assert.equal(normalizeProjectType("Social Media"), "socialmedia");
  assert.equal(normalizeProjectType("invalid"), undefined);

  assert.deepEqual(
    parseSpecifications([
      { name: "GITHUB_TOKEN", token: "tok_123" },
      { name: "", token: "" },
    ]),
    [{ name: "GITHUB_TOKEN", token: "tok_123" }]
  );
  assert.throws(() => parseSpecifications([{ name: "GITHUB_TOKEN", token: "" }]), /requires both name and token/i);

  assert.doesNotThrow(() =>
    validateCreateProject({
      title: "Meta Backend",
      type: "github",
      specifications: [{ name: "GITHUB_OWNER", token: "Rstar-1" }],
    })
  );
  assert.throws(() => validateCreateProject({}), /Project title is required/i);
  assert.throws(() => validateCreateProject({ title: "Demo", type: "unknown" }), /Project type must be one of/i);

  assert.doesNotThrow(() => validateUpdateProject({ title: "Updated", type: "hostinger" }));
  assert.throws(() => validateUpdateProject({ title: "   " }), /cannot be empty/i);
});

test("github.validation validates owner, repo, and per_page bounds", () => {
  assert.equal(validateOwnerParam("Rstar-1"), "Rstar-1");
  assert.throws(() => validateOwnerParam("-bad-owner"), /Valid GitHub owner/i);

  assert.equal(validateRepoParam("meta_dashboard.v2"), "meta_dashboard.v2");
  assert.throws(() => validateRepoParam("bad/repo"), /Valid GitHub repository/i);

  assert.equal(parsePerPage("50"), 50);
  assert.equal(parsePerPage("500", 30, 100), 100);
  assert.equal(parsePerPage("abc", 30, 100), 30);
});
