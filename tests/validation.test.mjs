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
  validateOAuthProvider,
  validateOAuthUrlQuery,
  validateOAuthCallback,
} = require("../dist/services/auth-service/src/modules/auth/auth.validation.js");
const { validateCreateUser, validateUpdateUser } = require("../dist/services/user-service/src/modules/users/user.validation.js");
const { validateCreateRole, validateUpdateRole } = require("../dist/services/role-service/src/modules/roles/role.validation.js");
const { validateCreateLead, validateUpdateLead } = require("../dist/services/leads-service/src/modules/leads/lead.validation.js");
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
const {
  validatePlatformParam,
  normalizeContentType,
  validateCreateSocialPost,
  validateApprovalBody,
} = require("../dist/services/social-service/src/modules/social/social.validation.js");
const {
  validateCreateBlogCategory,
  validateUpdateBlogCategory,
} = require("../dist/services/blog-service/src/modules/blog-categories/blogCategory.validation.js");
const {
  validateCreateBlog,
  validateUpdateBlog,
} = require("../dist/services/blog-service/src/modules/blogs/blog.validation.js");
const {
  validateCreateCategory,
  validateUpdateCategory,
} = require("../dist/services/product-service/src/modules/categories/category.validation.js");
const {
  validateCreateProduct,
  validateUpdateProduct,
} = require("../dist/services/product-service/src/modules/products/product.validation.js");
const {
  validateCreateSeo,
  validateUpdateSeo,
} = require("../dist/services/seo-service/src/modules/seo/seo.validation.js");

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

test("social.validation validates platforms, content formats, scheduling, and admin approval", () => {
  assert.equal(validatePlatformParam("YouTube"), "youtube");
  assert.throws(() => validatePlatformParam("tiktok"), /Platform must be one of/i);

  assert.equal(normalizeContentType("short", "youtube"), "short");
  assert.throws(() => normalizeContentType("carousel", "youtube"), /supports only/i);

  assert.doesNotThrow(() =>
    validateCreateSocialPost({
      platform: "youtube",
      contentType: "short",
      title: "Quick Product Demo",
      mediaUrl: "https://cdn.example.com/clip.mp4",
      scheduledAt: "2026-12-10T10:00:00Z",
    })
  );
  assert.throws(() => validateCreateSocialPost({ platform: "youtube", title: "No Video" }), /mediaUrl is required/i);
  assert.throws(
    () => validateCreateSocialPost({ platform: "instagram", contentType: "carousel", mediaUrls: ["https://a.jpg"] }),
    /at least 2 media URLs/i
  );

  assert.equal(validateApprovalBody({ decision: "approved" }), "approved");
  assert.throws(() => validateApprovalBody({ decision: "rejected" }), /Rejection reason/i);
});

test("auth.validation validates Meta OAuth providers, redirectUri, and callback payload", () => {
  assert.equal(validateOAuthProvider("Facebook"), "facebook");
  assert.equal(validateOAuthProvider("instagram"), "instagram");
  assert.throws(() => validateOAuthProvider("twitter"), /Unsupported OAuth provider/i);

  assert.deepEqual(validateOAuthUrlQuery({ redirectUri: "http://localhost:5173/login" }), {
    redirectUri: "http://localhost:5173/login",
    projectId: undefined,
  });
  assert.throws(() => validateOAuthUrlQuery({}), /redirectUri is required/i);
  assert.throws(() => validateOAuthUrlQuery({ redirectUri: "ftp://bad.local" }), /valid http or https/i);

  assert.deepEqual(
    validateOAuthCallback({
      code: "meta_auth_code_123",
      state: "signed.state",
      redirectUri: "http://localhost:5173/login",
    }),
    {
      code: "meta_auth_code_123",
      state: "signed.state",
      redirectUri: "http://localhost:5173/login",
      projectId: undefined,
    }
  );
  assert.throws(() => validateOAuthCallback({ redirectUri: "http://localhost:5173/login" }), /Authorization code/i);
});

test("blog, product, category, and seo validations enforce required fields and bounds", () => {
  assert.doesNotThrow(() => validateCreateBlogCategory({ categoryName: "Guides" }));
  assert.throws(() => validateCreateBlogCategory({}), /Category name/i);
  assert.throws(() => validateUpdateBlogCategory({ count: "not-a-number" }), /valid number/i);

  assert.doesNotThrow(() =>
    validateCreateBlog({ blogName: "PVC Guide", description: "Detailed guide", categoryId: "BCAT-001" })
  );
  assert.throws(() => validateCreateBlog({ description: "Missing title", categoryId: "BCAT-001" }), /Blog name/i);
  assert.throws(() => validateUpdateBlog({ description: "   " }), /cannot be empty/i);

  assert.doesNotThrow(() => validateCreateCategory({ categoryName: "Strip Curtains" }));
  assert.throws(() => validateCreateCategory({}), /Category name/i);
  assert.throws(() => validateUpdateCategory({ count: "xyz" }), /valid number/i);

  assert.doesNotThrow(() =>
    validateCreateProduct({ productName: "Clear PVC Roll", price: 1200, categoryId: "PCAT-001", severity: "low" })
  );
  assert.throws(() => validateCreateProduct({ productName: "No Price", categoryId: "PCAT-001" }), /Valid price/i);
  assert.throws(() => validateUpdateProduct({ severity: "bad-sev" }), /Severity must be one of/i);

  assert.doesNotThrow(() => validateCreateSeo({ name: "home", path: "/", type: "website" }));
  assert.throws(() => validateCreateSeo({ path: "/" }), /Page name/i);
  assert.throws(() => validateUpdateSeo({ type: "invalid" }), /type must be one of/i);
});
