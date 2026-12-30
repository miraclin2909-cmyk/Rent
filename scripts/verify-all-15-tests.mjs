import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:3000";

function getCookie(res) {
  const setCookie = res.headers.getSetCookie?.() || [];
  return setCookie.map((c) => c.split(";")[0]).join("; ");
}

async function req(path, { method = "GET", body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers["Cookie"] = cookie;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  let json = null;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    json = await res.json();
  }
  return { status: res.status, headers: res.headers, json, cookie: getCookie(res) };
}

async function main() {
  console.log("=== Running Critical Functional Verification (TEST 1 – TEST 15) ===");

  // Wait for server health
  for (let i = 0; i < 15; i++) {
    try {
      const r = await fetch(`${BASE}/api/categories`);
      if (r.ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }

  // TEST 1: Customer registers, logs in, views products, inspects features
  const uniqueEmail = `verify-${Date.now()}@example.com`;
  const reg = await req("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Verify Test User",
      email: uniqueEmail,
      phone: "+91 90000 12345",
      companyName: "<TEST_ORG>",
      password: "TestPassword@123",
    },
  });
  assert.equal(reg.status, 201, `TEST 1 register failed: ${JSON.stringify(reg.json)}`);
  const custCookie = reg.cookie;
  assert.ok(custCookie.includes("aimac_session"), "Session cookie missing after register");

  const productsRes = await req("/api/products");
  assert.equal(productsRes.status, 200);
  const prodList = productsRes.json.products;
  assert.ok(prodList.length >= 4, "Expected seeded placeholder products");
  const prd1 = prodList.find((p) => p.sku === "PRD-001");
  const prd3 = prodList.find((p) => p.sku === "PRD-003"); // rent-only
  const prd4 = prodList.find((p) => p.sku === "PRD-004"); // low-stock buy-only
  assert.ok(prd1 && prd3 && prd4, "Seeded SKU fixtures missing");
  assert.equal(prd1.name, "<PRODUCT_NAME>", "Product name must use <PRODUCT_NAME> placeholder");
  assert.ok(prd1.features.length > 0 && prd1.features[0].title === "<FEATURES>", "Features placeholder missing");
  console.log("PASS [TEST 1]: Register, login, browse catalog, inspect <PRODUCT_NAME> & <FEATURES>");

  // TEST 2: Customer submits purchase request and receives exact confirmation message
  const idempKey = `idem-${Date.now()}`;
  const buyRes = await req("/api/bookings", {
    method: "POST",
    cookie: custCookie,
    body: {
      bookingType: "BUY",
      productId: prd1.id,
      quantity: 1,
      customerName: "Verify Test User",
      customerEmail: uniqueEmail,
      customerPhone: "+91 90000 12345",
      deliveryAddress: "<TEST_ADDRESS>",
      city: "<CITY>",
      state: "<STATE>",
      postalCode: "110001",
      notes: "Automated verification purchase",
      idempotencyKey: idempKey,
    },
  });
  assert.equal(buyRes.status, 201, `TEST 2 failed: ${JSON.stringify(buyRes.json)}`);
  assert.equal(buyRes.json.message, "Your purchase will be verified and notify you soon.");
  const buyBookingId = buyRes.json.booking.id;
  console.log("PASS [TEST 2]: Purchase submitted with exact confirmation popup message");

  // Repeated submission with same idempotencyKey must NOT create duplicate
  const dupRes = await req("/api/bookings", {
    method: "POST",
    cookie: custCookie,
    body: {
      bookingType: "BUY",
      productId: prd1.id,
      quantity: 1,
      customerName: "Verify Test User",
      customerEmail: uniqueEmail,
      customerPhone: "+91 90000 12345",
      deliveryAddress: "<TEST_ADDRESS>",
      city: "<CITY>",
      state: "<STATE>",
      postalCode: "110001",
      idempotencyKey: idempKey,
    },
  });
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.json.booking.id, buyBookingId);
  assert.equal(dupRes.json.deduplicated, true);

  // Admin login
  const adminLogin = await req("/api/auth/login", {
    method: "POST",
    body: { email: "admin@example.com", password: "Admin@12345", portal: "admin" },
  });
  assert.equal(adminLogin.status, 200, "Admin login failed");
  const adminCookie = adminLogin.cookie;

  // TEST 3: Admin receives request & sees customer details
  const adminDetail = await req(`/api/admin/bookings/${buyBookingId}`, { cookie: adminCookie });
  assert.equal(adminDetail.status, 200);
  assert.equal(adminDetail.json.booking.customerEmail, uniqueEmail);
  assert.equal(adminDetail.json.availabilityChecks[0].sufficient, true);
  console.log("PASS [TEST 3]: Admin receives booking & inspects customer + live inventory");

  // TEST 4: Admin checks inventory and approves request (status -> APPROVED_PAYMENT_PENDING, NOT CONFIRMED)
  const approveRes = await req(`/api/admin/bookings/${buyBookingId}/approve`, {
    method: "POST",
    cookie: adminCookie,
    body: {
      subtotal: 45000,
      taxAmount: 8100,
      deliveryCharge: 1000,
      securityDeposit: 0,
      discountAmount: 0,
      paymentInstructions: "Test bank instructions <BANK_ACCOUNT_DETAILS>",
      paymentDeadline: new Date(Date.now() + 2 * 86400000).toISOString(),
    },
  });
  assert.equal(approveRes.status, 200, `TEST 4 approve failed: ${JSON.stringify(approveRes.json)}`);
  assert.equal(approveRes.json.booking.status, "APPROVED_PAYMENT_PENDING");
  console.log("PASS [TEST 4]: Admin approved request (NOT auto-confirmed)");

  // TEST 5: Customer receives approval notification & payment instructions
  const custNotifs = await req("/api/notifications", { cookie: custCookie });
  assert.ok(
    custNotifs.json.notifications.some((n) => n.type === "BOOKING_APPROVED" && n.bookingRequestId === buyBookingId),
    "Customer did not receive approval notification"
  );
  const custBookingDetail = await req(`/api/bookings/${buyBookingId}`, { cookie: custCookie });
  assert.equal(custBookingDetail.json.booking.quotation.totalPayable, 54100);
  console.log("PASS [TEST 5]: Customer received approval notification & quotation instructions");

  // TEST 14: Rejected payment MUST NOT confirm booking!
  const badPayRes = await req(`/api/bookings/${buyBookingId}/payments`, {
    method: "POST",
    cookie: custCookie,
    body: { method: "BANK_NEFT_RTGS", transactionReference: "UTR-INVALID-000" },
  });
  assert.equal(badPayRes.status, 201);
  const badPayId = badPayRes.json.payment.id;

  const rejPayRes = await req(`/api/admin/payments/${badPayId}/verify`, {
    method: "POST",
    cookie: adminCookie,
    body: { action: "REJECT", remarks: "Reference not found in statement" },
  });
  assert.equal(rejPayRes.status, 200);
  assert.equal(rejPayRes.json.bookingStatus, "APPROVED_PAYMENT_PENDING");
  const afterRejBooking = await req(`/api/bookings/${buyBookingId}`, { cookie: custCookie });
  assert.notEqual(afterRejBooking.json.booking.status, "CONFIRMED");
  console.log("PASS [TEST 14]: Rejected payment does NOT confirm booking");

  // TEST 6: Customer submits valid payment details
  const goodPayRes = await req(`/api/bookings/${buyBookingId}/payments`, {
    method: "POST",
    cookie: custCookie,
    body: { method: "BANK_NEFT_RTGS", transactionReference: "UTR-VALID-999111" },
  });
  assert.equal(goodPayRes.status, 201);
  const goodPayId = goodPayRes.json.payment.id;
  console.log("PASS [TEST 6]: Customer submitted payment details for verification");

  // TEST 7: Admin verifies payment -> CONFIRMED & commits inventory
  const verifyRes = await req(`/api/admin/payments/${goodPayId}/verify`, {
    method: "POST",
    cookie: adminCookie,
    body: { action: "VERIFY", remarks: "Confirmed in bank ledger" },
  });
  assert.equal(verifyRes.status, 200, `TEST 7 failed: ${JSON.stringify(verifyRes.json)}`);
  assert.equal(verifyRes.json.bookingStatus, "CONFIRMED");
  console.log("PASS [TEST 7]: Admin verified payment & booking confirmed atomically");

  // TEST 8: Customer receives final booking confirmation notification
  const postConfirmNotifs = await req("/api/notifications", { cookie: custCookie });
  assert.ok(
    postConfirmNotifs.json.notifications.some(
      (n) => n.type === "BOOKING_CONFIRMED" && n.bookingRequestId === buyBookingId
    )
  );
  console.log("PASS [TEST 8]: Customer received final booking confirmation notification");

  // TEST 9: Admin updates shipment status & customer sees update
  const shipRes = await req(`/api/admin/bookings/${buyBookingId}/shipment`, {
    method: "PATCH",
    cookie: adminCookie,
    body: {
      status: "SHIPPED",
      shippingPartner: "<LOGISTICS_PARTNER>",
      trackingNumber: "TRK-VERIFY-777",
    },
  });
  assert.equal(shipRes.status, 200);
  const afterShip = await req(`/api/bookings/${buyBookingId}`, { cookie: custCookie });
  assert.equal(afterShip.json.booking.shipment.trackingNumber, "TRK-VERIFY-777");
  assert.equal(afterShip.json.booking.status, "SHIPPED");
  console.log("PASS [TEST 9]: Admin updated shipment & customer sees live tracking status");

  // TEST 10 & TEST 11: Rental request & overlapping rental conflict prevention
  const start1 = new Date(Date.now() + 40 * 86400000).toISOString().split("T")[0];
  const end1 = new Date(Date.now() + 45 * 86400000).toISOString().split("T")[0];
  const rentRes1 = await req("/api/bookings", {
    method: "POST",
    cookie: custCookie,
    body: {
      bookingType: "RENT",
      productId: prd3.id,
      quantity: 4, // PRD-003 total fleet is 6
      startDate: start1,
      endDate: end1,
      eventLocation: "<TEST_SITE>",
      customerName: "Verify Test User",
      customerEmail: uniqueEmail,
      customerPhone: "+91 90000 12345",
      deliveryAddress: "<TEST_ADDRESS>",
      city: "<CITY>",
      state: "<STATE>",
      postalCode: "110001",
    },
  });
  assert.equal(rentRes1.status, 201, `TEST 10 failed: ${JSON.stringify(rentRes1.json)}`);
  assert.equal(rentRes1.json.message, "Your purchase will be verified and notify you soon.");
  const rentId1 = rentRes1.json.booking.id;

  // Approve rent 1 (reserves 4 units for that window)
  const rentApp1 = await req(`/api/admin/bookings/${rentId1}/approve`, {
    method: "POST",
    cookie: adminCookie,
    body: {
      subtotal: 29000,
      taxAmount: 5220,
      deliveryCharge: 1000,
      securityDeposit: 32000,
      discountAmount: 0,
      paymentInstructions: "<BANK_ACCOUNT_DETAILS>",
      paymentDeadline: new Date(Date.now() + 2 * 86400000).toISOString(),
    },
  });
  assert.equal(rentApp1.status, 200);

  // Overlapping rental asking for 4 more units (only 2 left!) MUST FAIL!
  const overlapStart = new Date(Date.now() + 42 * 86400000).toISOString().split("T")[0];
  const overlapEnd = new Date(Date.now() + 47 * 86400000).toISOString().split("T")[0];
  const rentOverlap = await req("/api/bookings", {
    method: "POST",
    cookie: custCookie,
    body: {
      bookingType: "RENT",
      productId: prd3.id,
      quantity: 4,
      startDate: overlapStart,
      endDate: overlapEnd,
      eventLocation: "<CONFLICT_SITE>",
      customerName: "Verify Test User",
      customerEmail: uniqueEmail,
      customerPhone: "+91 90000 12345",
      deliveryAddress: "<TEST_ADDRESS>",
      city: "<CITY>",
      state: "<STATE>",
      postalCode: "110001",
    },
  });
  assert.equal(rentOverlap.status, 400, "Overlapping rental booking should have been blocked!");
  console.log("PASS [TEST 10 & 11]: Rental submitted & overlapping rental conflict blocked");

  // TEST 12: Purchase exceeding available stock MUST FAIL
  const overBuy = await req("/api/bookings", {
    method: "POST",
    cookie: custCookie,
    body: {
      bookingType: "BUY",
      productId: prd4.id,
      quantity: 999,
      customerName: "Verify Test User",
      customerEmail: uniqueEmail,
      customerPhone: "+91 90000 12345",
      deliveryAddress: "<TEST_ADDRESS>",
      city: "<CITY>",
      state: "<STATE>",
      postalCode: "110001",
    },
  });
  assert.equal(overBuy.status, 400, "Purchase exceeding stock should have been blocked!");
  console.log("PASS [TEST 12]: Purchase exceeding available stock blocked");

  // TEST 13: Unauthorized customer cannot access admin routes or other customers' records
  const custToAdminApi = await req("/api/admin/overview", { cookie: custCookie });
  assert.equal(custToAdminApi.status, 403, "Customer must get 403 on /api/admin/overview");
  const custToAdminPage = await req("/admin/dashboard", { cookie: custCookie });
  assert.equal(custToAdminPage.status, 307, "Customer must be redirected from /admin/dashboard");
  const custToAdminLogin = await req("/api/auth/login", {
    method: "POST",
    body: { email: uniqueEmail, password: "TestPassword@123", portal: "admin" },
  });
  assert.equal(custToAdminLogin.status, 403, "Customer must be denied at admin login portal");

  // Check customer cannot read another customer's booking
  const cust2Login = await req("/api/auth/login", {
    method: "POST",
    body: { email: "ops.buyer@example.com", password: "Customer@12345", portal: "customer" },
  });
  const crossAccess = await req(`/api/bookings/${buyBookingId}`, { cookie: cust2Login.cookie });
  assert.equal(crossAccess.status, 403, "Customer 2 must not read Customer 1 booking");
  console.log("PASS [TEST 13]: RBAC & cross-customer isolation strictly enforced");

  // TEST 15: Simultaneous approvals MUST NOT double-approve or double-allocate!
  const raceBuy = await req("/api/bookings", {
    method: "POST",
    cookie: custCookie,
    body: {
      bookingType: "BUY",
      productId: prd1.id,
      quantity: 1,
      customerName: "Verify Race Test",
      customerEmail: uniqueEmail,
      customerPhone: "+91 90000 12345",
      deliveryAddress: "<TEST_ADDRESS>",
      city: "<CITY>",
      state: "<STATE>",
      postalCode: "110001",
    },
  });
  const raceId = raceBuy.json.booking.id;
  const approvePayload = {
    subtotal: 45000,
    taxAmount: 8100,
    deliveryCharge: 0,
    securityDeposit: 0,
    discountAmount: 0,
    paymentInstructions: "<BANK_ACCOUNT_DETAILS>",
    paymentDeadline: new Date(Date.now() + 2 * 86400000).toISOString(),
  };
  const [a1, a2] = await Promise.all([
    req(`/api/admin/bookings/${raceId}/approve`, { method: "POST", cookie: adminCookie, body: approvePayload }),
    req(`/api/admin/bookings/${raceId}/approve`, { method: "POST", cookie: adminCookie, body: approvePayload }),
  ]);
  const statuses = [a1.status, a2.status].sort();
  assert.deepEqual(statuses, [200, 400], `Expected exactly one approval to win, got ${statuses}`);
  console.log("PASS [TEST 15]: Simultaneous approvals & idempotent retries prevented double allocation");

  console.log("\nALL 15 CRITICAL FUNCTIONAL TESTS PASSED!");
}

main().catch((err) => {
  console.error("TEST FAILURE:", err);
  process.exit(1);
});
