import test from "node:test";
import assert from "node:assert/strict";

import {
  activeHrefFor,
  breadcrumbsFor,
  filterNavigation,
  findNavItem,
  isActivePath,
  navigation,
  navigationPermissions,
} from "../src/config/navigation.ts";

const REQUIRED_GROUPS = [
  "Dashboard",
  "Event Management",
  "Catalogue",
  "Enquiries",
  "CRM",
  "Bookings",
  "Payments",
  "Tickets",
  "Check-in",
  "Customers",
  "Staff and Access",
  "CMS",
  "Notifications",
  "Support",
  "Reports",
  "Settings",
];

test("navigation has every required group, in order", () => {
  assert.deepEqual(
    navigation.map((group) => group.label),
    REQUIRED_GROUPS,
  );
});

test("every item has a permission in ADR-007 key format and a unique href", () => {
  const hrefs = new Set<string>();
  for (const group of navigation) {
    assert.ok(group.items.length > 0, `${group.label} has items`);
    for (const item of group.items) {
      assert.match(item.permission, /^[a-z_]+(\.[a-z_]+){1,2}$/, `${item.href} permission format`);
      assert.match(item.href, /^\/([a-z-]+(\/[a-z-]+)*)?$/, `${item.href} href format`);
      assert.ok(!hrefs.has(item.href), `${item.href} is unique`);
      hrefs.add(item.href);
    }
  }
});

test("filterNavigation is deny-by-default", () => {
  assert.deepEqual(filterNavigation(navigation, []), []);
});

test("filterNavigation keeps only granted items and drops empty groups", () => {
  const result = filterNavigation(navigation, ["events.read", "rbac.roles.read"]);
  assert.deepEqual(
    result.map((group) => [group.label, group.items.map((item) => item.label)]),
    [
      ["Event Management", ["Events"]],
      ["Staff and Access", ["Roles and permissions"]],
    ],
  );
});

test("filterNavigation does not mutate the source config", () => {
  const before = JSON.stringify(navigation);
  filterNavigation(navigation, ["events.read"]);
  assert.equal(JSON.stringify(navigation), before);
});

test("granting every navigation permission shows everything", () => {
  assert.equal(filterNavigation(navigation, navigationPermissions()).length, navigation.length);
});

test("findNavItem matches exact paths, with or without a trailing slash", () => {
  assert.equal(findNavItem("/payments/refunds")?.item.label, "Refunds");
  assert.equal(findNavItem("/payments/refunds/")?.item.label, "Refunds");
  assert.equal(findNavItem("/payments/reconciliation")?.item.permission, "payments.read");
  assert.equal(findNavItem("/payments/unknown"), null);
  assert.equal(findNavItem("/")?.group.id, "dashboard");
});

test("breadcrumbs", () => {
  assert.deepEqual(breadcrumbsFor("/"), [{ label: "Dashboard" }]);
  assert.deepEqual(breadcrumbsFor("/crm/leads"), [
    { label: "Dashboard", href: "/" },
    { label: "CRM" },
    { label: "Leads" },
  ]);
  // Pages below a listed section link back to it.
  assert.deepEqual(breadcrumbsFor("/events/123"), [
    { label: "Dashboard", href: "/" },
    { label: "Event Management" },
    { label: "Events", href: "/events" },
  ]);
  // Unknown paths (404s, development pages) fall back to the root crumb.
  assert.deepEqual(breadcrumbsFor("/nope"), [{ label: "Dashboard" }]);
});

test("isActivePath", () => {
  assert.equal(isActivePath("/", "/"), true);
  assert.equal(isActivePath("/events", "/"), false);
  assert.equal(isActivePath("/events/123", "/events"), true);
  assert.equal(isActivePath("/events-archive", "/events"), false);
});

test("activeHrefFor picks the most specific link", () => {
  assert.equal(activeHrefFor("/payments/refunds"), "/payments/refunds");
  assert.equal(activeHrefFor("/payments"), "/payments");
  assert.equal(activeHrefFor("/events/123/edit"), "/events");
  assert.equal(activeHrefFor("/"), "/");
  assert.equal(activeHrefFor("/no-such-page"), null);
  // Only among the links the user can see.
  const visible = filterNavigation(navigation, ["payments.read"]);
  assert.equal(activeHrefFor("/payments/refunds", visible), "/payments");
});

test("filterNavigation shows a Super Admin every item, and nobody else anything unearned", () => {
  const all = filterNavigation(navigation, [], { all: true });
  assert.deepEqual(navigationPermissions(all).sort(), navigationPermissions().sort());
  assert.deepEqual(filterNavigation(navigation, [], { all: false }), []);
});
